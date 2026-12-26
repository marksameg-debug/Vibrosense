# VibroSense

Open the standalone VibroSense.html in Chrome or Edge for an offline demonstration. It starts with 60 feature windows and continues at one row per second. The playback clock is illustrative. The predictions, probabilities and inference durations came from the supplied forest running on the development computer. This does not measure Pi latency. No cloud or Pi is needed for this preview.

Use the small sliders at bottom right → Manual/demo output → choose a condition → Apply. The badge stays visible. Return to automatic clears it. The standalone sandbox uses local browser storage, has no cloud authority and cannot control machinery. Closing the page stops playback. Storage restrictions on file URLs may prevent persistence. In the connected dashboard these operations require the device owner and are logged in PostgreSQL. The chart and original prediction always retain their source. Pause freezes the trend view only. History uses a snapshot time, Reset advances it. Export page downloads the displayed rows, including the original payload and display mode at receipt. Use origin=sensor and original prediction fields for measured data. Never treat chosen as ground truth.

## Run the project

Use Node 24 and npm. From the extracted folder run:

```sh
npm ci
npm run build
npm run lab
```

Open http://127.0.0.1:3000 and use the randomly generated LOCAL_ADMIN terminal token. A second private browser can use LOCAL_VIEWER. This local PostgreSQL lab shares all lab devices with its test viewer, stores data under .local-data and uses polling. Keep it on loopback. Tokens rotate on restart. Use a clean folder without a cloud environment for this lab. For the normal Next server use npm run dev or npm run build followed by npm start. With no configuration the normal site offers a setup screen and an explicit offline replay. To rebuild the single-file preview run node offline.mjs after the webpack build.

## Deploy under mmonsef only

1. Verify the active Supabase and hosting accounts belong to mmonsef before creating or changing resources. No cloud account was used during development. Start with an empty Supabase project. In SQL Editor execute supabase/migrations/001_monitor.sql once. It uses the standard Supabase roles, auth.uid(), public Data API schema and supabase_realtime publication. Ensure the Data API is enabled. Only changed device IDs and timestamps are sent over Realtime. The browser retrieves data through the authorized server route. See [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) and [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
2. Disable public signups. Create a confirmed email/password user for the owner in Authentication → Users. Copy that user UUID into this SQL and execute it as project administrator.

```sql
insert into public.members(id,role) values ('OWNER-USER-UUID','admin');
```

3. Copy .env.example to .env.local for development. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the project URL and publishable key. Set SUPABASE_SECRET_KEY to a server-only Supabase secret key. Never set LOCAL_ADMIN or LOCAL_VIEWER in hosting. Never send the Supabase secret to the Pi. Keep all secrets out of Git.
4. Use a private mmonsef repository with app/, package files, tsconfig.json, next.config.mjs, postcss.config.mjs and supabase/. Exclude pi/, lab databases, raw data, .env files, tests and notebooks from hosted uploads. The app bundles app/preview.json, so demo feature summaries and predictions are visible to site visitors. Only publish if sharing these simulated examples is intended. Use a Node Next.js host under mmonsef with HTTPS, enter the three cloud variables before build and run npm ci, npm run build and npm start (or the Next.js preset). Do not use static export. Add a host request rate limit for /api, especially unauthenticated traffic. No router forwarding is required.
5. Sign in, open Devices, register a name and motor ID, optionally enter a temperature threshold in °C, then Issue key. Save the key immediately. Reissuing replaces it. Revoke disables it. Register separate devices for replay and physical telemetry to avoid mixing streams. Use one sender per device. The names are case sensitive.
6. To grant read-only access create another confirmed Auth user, then run the following with the actual IDs. Repeat the viewers insert for each permitted device. Delete the corresponding viewers row to revoke access.

```sql
insert into public.members(id,role) values ('VIEWER-USER-UUID','viewer');
insert into public.viewers(device,member) values ('DEVICE-UUID','VIEWER-USER-UUID');
```

7. Open a second signed-in browser and verify the subscription says Subscribed. Check GET /api for the configuration mode and use the replay below to verify receipt time, history and manual changes in both sessions. The mode endpoint alone does not test credentials. Polling is the fallback. Check public.audit in SQL Editor for changes. A device is considered connected for 20 s after a valid upload. Freshness expires after 15 s from acquisition. Clock-suspect or historical rows are preserved in History without driving alerts. Keep browser, Pi and server clocks synchronized. A wrong but plausible timestamp cannot be detected reliably. The queue display is a pre-upload snapshot and may lag by one batch.

## Raspberry Pi 4

Use a 64-bit OS and Python 3.12. The artifact records 3.12.14. Keep the included trusted file at pi/final model.joblib alongside sender.py and VibroSense_CSVs.zip. The reader checks its SHA-256 before joblib deserialization. Do not substitute untrusted artifacts. No model upload endpoint exists.

```sh
cd pi
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python sender.py inspect
cp device.env.example device.env
chmod 600 device.env
# Edit device.env privately first. Quote shell values with spaces.
set -a
. ./device.env
set +a
python sender.py replay SIMULATED
```

Set VS_URL=https://YOUR-HOST/api?op=ingest, VS_DEVICE to the registered UUID, VS_MOTOR to the exact motor ID and VS_TOKEN to the device key. For a same-computer lab only, use http://127.0.0.1:3000/api?op=ingest. A Pi cannot reach another computer via that loopback address. Use HTTPS for the actual Pi. Run python sender.py replay KAIST with separate device settings and VS_DB=kaist.sqlite. Either replay reads the matching archived CSV directly, predicts from ordered features and ignores labels. Ctrl+C stops it. Run python sender.py drain to finish a saved queue. python preview.py regenerates the web preview from SIMULATED in a full source checkout.

### Existing acquisition loop

Create one Sender in the acquisition thread. Call submit once per completed summary at the desired cadence. The durable SQLite write is synchronous. Network I/O uses a separate thread. Do not equate the send interval with a classifier window. Use the real acquisition timestamp in UTC. Omit unavailable measurements. Example integration with existing variables:

```python
from sender import Sender, telemetry, infer, models
sender = Sender("physical.sqlite")
# In the existing loop, pass verified summary values only
event = telemetry(temperature=temperature_c, vibration=axis_statistics,
                  unit="g", rate=actual_hz, window=duration_seconds,
                  calibration=calibration_id, at=acquired_iso)
sender.submit(event)
```

axis_statistics is a dictionary with available X_RMS, Y_RMS, Z_RMS, X_Peak, Y_Peak and Z_Peak. Allowed physical units are g or m/s². Alternatively pipe one JSON telemetry argument object per line into python sender.py stdin. For example, an unavailable reading is {"temperature":null,"vibration":{},"flags":["no samples"]}. Use nulls instead of NaN. Handle BufferError or local disk failures by retaining the unsaved sample upstream and alarming the operator.

Only after independently verifying exact feature definitions, units, calibration and window processing, load bundle = models()["SIMULATED"] once and call event.update(infer(bundle, feature_dict, verified_units)) before submit. Catch configuration errors, leave the prediction null and report status. Do not copy unknown unit tags onto physical readings. The feature order is Z_RMS, Y_Kurtosis, temperature_c, X_Kurtosis, Y_Crest, X_RMS, Z_Crest, X_Crest, Z_Kurtosis, Z_Peak. This model was trained on simulated examples. KAIST uses 13 features in its own order and separates stage0 from stage1+ only. Its temperatures lack verified units and are omitted from the Celsius chart. Neither model establishes real diagnostic accuracy. The poster's figures are not used as live performance.

### Optional direct hardware reader

Use only with verified wiring and no competing driver. Enable I²C and SPI in Raspberry Pi configuration. Install pip install smbus2 spidev in the Pi environment. Confirm MPU6050 address (VS_ADDRESS defaults to 0x68) and bus (VS_BUS=1), MCP3008 SPI bus/chip select (VS_SPI_BUS=0, VS_SPI_CS=0). Set VS_CHANNEL 0–7, VS_FIXED and VS_R25 in ohms, VS_BETA in kelvin and VS_NTC_SIDE to ground or reference according to the actual divider. The beta conversion assumes the divider supply equals ADC reference. Verify against a reference thermometer and check mounting, range, gravity removal, clipping and timing. Set VS_CALIBRATION only for a real calibration ID. Reload the environment and run python acquire.py. This reports nominal g using the configured accelerometer range, mean-removed RMS and absolute peak per summary, actual polling throughput and elapsed duration. Polling is not precise sensor sample timing. VS_POLL_HZ defaults to 100 and VS_INTERVAL to 1 second. No raw classification is enabled.

For unattended operation place pi/ and its venv in /opt/vibrosense/pi, provide a vibrosense service user with i2c and spi access, copy the completed environment to /etc/vibrosense.env with root-only permissions and install vibrosense.service under /etc/systemd/system. Run sudo systemctl daemon-reload and sudo systemctl enable --now vibrosense. Check journalctl -u vibrosense -f. Queue files live in /var/lib/vibrosense. Keep VS_CLOCK=unknown until synchronization is verified. Use suspect if known unreliable. The service does not wait for Wi-Fi.

## Transfer contract and checks

POST /api?op=ingest with Authorization: Bearer DEVICE_TOKEN and Content-Type: application/json. See pi/example.json for a sanitized v1 request. Replace identifiers, timestamps and key before use. The sender assigns a UUID, session and sequence, stores JSON in SQLite WAL, then sends up to 20 events and 65,536 bytes per request. Server receipt time is generated in PostgreSQL. Only IDs returned in accepted after commit are removed. Use a unique UUID per distinct reading. Duplicate IDs are acknowledged without rewriting stored content. Limit one request per 100 ms per device. The client drains at most five batches per second. Typical JSON is roughly 1 kB/event, about 86 MB/day at 1 Hz before headers and TLS. Budget additional traffic for reconnects, dashboard refreshes and history. Long charts downsample to approximately 240 points. A 1 h query can fetch up to 3,601 rows. Set database retention and hosting limits to match use.

Failures back off with jitter up to 60 seconds. HTTP 413/422 cause batch splitting and quarantine of single rejected items. Authentication and service failures keep the queue. Inspect SELECT id,error FROM outbox WHERE error IS NOT NULL in SQLite. Correct the cause and repair a backed-up record before resetting its error to NULL. VS_CAPACITY defaults to 604800 total rows including quarantine. Full or unwritable storage raises an explicit error. Monitor disk space and service logs during outages. A disconnected dashboard can only report the last received queue snapshot.

Other POST operations use a Supabase user access token and the same /api?op= route. See app/api/route.ts for list, register, history, key, display and ack validation. The server verifies Auth and the SQL function checks device ownership or viewer membership. Only the service role can execute the function. Upload keys are random and stored as digests. Readings are append-only through the API. Display mode is captured at receipt, never retroactively assigned to the acquisition time.

For local regression tests after npm run build, set CHROME to a Chromium executable and PYTHON to the Python environment executable. Run node test.mjs in a clean lab copy with no cloud settings or other lab process. It creates local test devices. Run node offline.mjs then node qa.mjs to test the standalone UI. Tests use local PostgreSQL and loopback HTTP. Hosted Supabase Auth, RLS notifications, real HTTPS, systemd and physical sensor operation still need commissioning.
