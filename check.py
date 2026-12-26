import os, sqlite3, tempfile
from sender import Sender, replay, infer, models
from urllib.error import URLError

with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp,'test.sqlite')
    b = models()['SIMULATED']
    for v,u in [({},b['units']),({k:1 for k in b['features']},{}),
                ({k:float('nan') for k in b['features']},b['units'])]:
        try:
            infer(b,v,u)
        except ValueError:
            continue
        raise AssertionError('invalid feature accepted')
    assert next(replay('KAIST'))['prediction'] in ('stage0','stage1+')
    rows = replay('SIMULATED')
    s = Sender(path,False)
    s.submit(next(rows))
    s.submit(dict(next(rows),temperature='not a number'))
    s.submit(next(rows))
    s.url='http://127.0.0.1:1/'
    try:
        s.drain(s.db)
    except URLError:
        pass
    assert s.db.execute('select count(*) from outbox').fetchone()[0]==3
    s.db.close()
    s = Sender(path,False)
    import time
    for i in range(5):
        time.sleep(.22)
        if not s.drain(s.db):
            break
    assert s.db.execute('select error from outbox').fetchall()==[('422',)]
    s.db.close()
    print('Python replay, feature rejection, network failure, queue reopen, quarantine and commit passed')
