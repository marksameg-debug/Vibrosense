"""VibroSense edge adapter. Network I/O runs only in the drain thread."""
import csv, hashlib, io, json, os, random, sqlite3, sys, threading, time, uuid, zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
SHA = '00ef581aa181a37f595bd6017d96ce2712a486baf5e984633ca63c71f91d5729'


def now():
    return datetime.now(timezone.utc).isoformat()


def models():
    import joblib
    path = ROOT / 'final model.joblib'
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unexpected artifact")
    return joblib.load(path)


def infer(bundle, features, units):
    import numpy as np
    names = list(bundle['features'])
    if any(n not in features or units.get(n) != bundle['units'][n] for n in names):
        raise ValueError("Missing feature or incompatible units")
    x = np.asarray([[float(features[n]) for n in names]])
    if len(set(names)) != len(names):
        raise ValueError("Duplicate feature")
    model = bundle['model']
    if not np.isfinite(x).all() or x.shape != (1, model.n_features_in_):
        raise ValueError("Invalid feature vector")
    start = time.perf_counter()
    probabilities = model.predict_proba(x)[0]
    elapsed = (time.perf_counter() - start) * 1000
    labels = model.classes_.tolist()
    if labels != list(bundle["classes"]):
        raise ValueError("Class order mismatch")
    return dict(prediction=str(labels[int(probabilities.argmax())]),
                probabilities=dict(zip(labels, probabilities.tolist())), ms=elapsed,
                model=bundle['source'], version=bundle['version'],
                provenance=bundle['status'], status='ready')


def telemetry(temperature=None, vibration=None, unit=None, rate=None, window=None,
              calibration=None, schema='summary-v1', clock='unknown', at=None, flags=None):
    return dict(at=at or now(), temperature=temperature, temperatureUnit='degC',
                vibration=vibration or {}, unit=unit, rate=rate, window=window,
                calibration=calibration, schema=schema, clock=clock, flags=flags or [],
                origin='sensor', model=None, version=None, prediction=None,
                probabilities=None, ms=None, provenance=None,
                status='Model unavailable · verify units, calibration and window processing')


def replay(key):
    b = models()[key]
    with zipfile.ZipFile(ROOT / 'VibroSense_CSVs.zip') as z:
        rows = csv.DictReader(io.TextIOWrapper(z.open(b['origin']), encoding='utf-8-sig'))
        for i, row in enumerate(rows):
            axes = {k: float(row[k]) for k in row if k.endswith(('_RMS','_Peak'))}
            t = float(row['temperature_c']) if 'temperature_c' in row else None
            e = telemetry(t, axes, key+'_native_unknown', schema=b['origin'],
                          flags=['unverified native units','CSV row '+str(i+2)])
            e.update(infer(b, row, b['units']), origin='replay')
            yield e


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Sender:
    def __init__(self, path='queue.sqlite', start=True):
        self.url, self.device, self.motor, self.token = [os.environ[k] for k in
            ('VS_URL','VS_DEVICE','VS_MOTOR','VS_TOKEN')]
        u = urlsplit(self.url)
        if u.scheme != 'https' and not (u.scheme == 'http' and u.hostname in ('localhost','127.0.0.1')):
            raise ValueError('HTTPS required')
        self.path = path
        self.capacity = int(os.getenv('VS_CAPACITY','604800'))
        self.last_wall = None
        self.session, self.seq = str(uuid.uuid4()), 0
        self.db = sqlite3.connect(path)
        self.db.execute('pragma journal_mode=WAL')
        self.db.execute('pragma synchronous=FULL')
        self.db.execute('create table if not exists outbox(id text primary key, data text, error text)')
        self.db.execute('create table if not exists binding(device text,motor text)')
        pair = self.db.execute('select * from binding').fetchone()
        if pair and pair != (self.device,self.motor):
            raise ValueError('Use a separate queue per device and motor')
        if not pair:
            self.db.execute('insert into binding values(?,?)',(self.device,self.motor))
        self.db.commit()
        self.halt = threading.Event()
        if start:
            threading.Thread(target=self.run, daemon=True).start()

    def submit(self, reading):
        self.seq += 1
        e = dict(reading, v=1, id=str(uuid.uuid4()), device=self.device, motor=self.motor,
                 session=self.session, seq=self.seq)
        wall = datetime.fromisoformat(e['at']).timestamp()
        if self.last_wall is not None and wall < self.last_wall:
            e['clock'] = 'suspect'
        self.last_wall = max(wall, self.last_wall or wall)
        data = json.dumps(e, allow_nan=False, default=lambda x: x.item())
        with self.db:
            if self.db.execute('select count(*) from outbox').fetchone()[0] >= self.capacity:
                raise BufferError('Queue full: preserve this event and free space before retrying')
            self.db.execute('insert into outbox values(?,?,null)', (e['id'],data))
        return e['id']

    def drain(self, db):
        batch = db.execute('select id,data from outbox where error is null order by rowid limit 20').fetchall()
        if not batch:
            return False
        pending, dead = db.execute('select count(*) filter(where error is null),count(error) from outbox').fetchone()
        body = dict(device=self.device, motor=self.motor,
                    queue=dict(pending=pending, quarantine=dead, capacity=self.capacity))
        while batch:
            raw = json.dumps(dict(body, events=[json.loads(x) for _,x in batch])).encode()
            try:
                if len(raw)>65536:
                    raise HTTPError(self.url,413,'too large',{},None)
                req = Request(self.url, raw, {'Authorization':'Bearer '+self.token,
                                             'Content-Type':'application/json'})
                with build_opener(NoRedirect).open(req, timeout=10) as res:
                    ack = set(json.load(res)['accepted']).intersection(x for x,_ in batch)
                if not ack:
                    raise ValueError('No acknowledgement')
                with db:
                    db.executemany('delete from outbox where id=?', [(x,) for x in ack])
                return True
            except HTTPError as err:
                if err.code not in (413,422):
                    raise
                if len(batch)>1:
                    batch = batch[:len(batch)//2]
                    continue
                with db:
                    db.execute('update outbox set error=? where id=?',(str(err.code),batch[0][0]))
                print('Quarantined',batch[0][0],err.code,file=sys.stderr)
                return True

    def run(self):
        db = sqlite3.connect(self.path)
        delay = 1
        while not self.halt.is_set():
            try:
                sent = self.drain(db)
                delay = 1
                self.halt.wait(.2 if sent else .5)
            except Exception as err:
                print('Upload pending',type(err).__name__,getattr(err,'code',''),file=sys.stderr)
                self.halt.wait(random.uniform(delay/2,delay))
                delay = min(60,delay*2)


if __name__ == '__main__':
    action = sys.argv[1]
    if action == 'inspect':
        for name,b in models().items():
            print(name,{k:v for k,v in b.items() if k not in ('model','evaluation')})
            print(next(replay(name)))
    else:
        sender = Sender(os.getenv('VS_DB','queue.sqlite'))
        if action == 'stdin':
            for line in sys.stdin:
                sender.submit(telemetry(**json.loads(line)))
        elif action == 'replay':
            for event in replay(sys.argv[2]):
                sender.submit(event)
                time.sleep(float(os.getenv('VS_INTERVAL','1')))
        elif action != 'drain':
            raise ValueError(action)
        while sender.db.execute('select 1 from outbox where error is null limit 1').fetchone():
            time.sleep(1)
