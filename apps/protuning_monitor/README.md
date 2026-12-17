# ProTuning 1.1.0 for BMW iDrive 8 and iDrive 7

ProTuning Angola performance monitor for the G80 M3. The six-cylinder layout is selected by default. iDrive 8 uses a wide dashboard and puts temperatures, fuel pressure and lambda beside the main gauges when the full-screen renderer is active. iDrive 7 keeps the compact layout.

## Install through MGU Store

Choose one source for the app and its updates. Both packages use the same ID, `protuning_monitor`. SparkLine and ProTuning keep separate settings and log directories. Install while parked.

### Existing SparkLine GitHub source

1. Unzip the GitHub package. Copy the files inside `apps/protuning_monitor/` into [that same folder on main](https://github.com/sparklinetuning/idrive7-apps-sparklinetuning/tree/main/apps/protuning_monitor). Replace the matching files and commit. Keep the folder name lowercase.
2. Check [app.json](https://github.com/sparklinetuning/idrive7-apps-sparklinetuning/blob/main/apps/protuning_monitor/app.json) for version `1.1.0` and both `ID7` and `ID8`. It should sit directly inside the folder beside `main.js`. Leave the rest of the repository intact.
3. In MGU Store, check that your existing SparkLine source follows **Branch → main**. Use **Settings → Check now**. Select **Store → All sources** and open **ProTuning 1.1.0**.
4. Choose **Install** or **Update**. Once it finishes, on iDrive 8 choose **Settings → Restart head unit**. Open ProTuning from the car's apps after the restart.

### USB source

1. Extract the separate USB archive to the top level of the stick. Confirm the path `mgu-repo/protuning/mgu-repo.json`.
2. Plug it into the car. Check **Sources** in MGU Store for the USB drive. Select **Store → All sources → ProTuning 1.1.0** from USB and choose **Install**. Leave the stick connected until the build and install finish.
3. On iDrive 8 choose **Settings → Restart head unit**, then open ProTuning from the car's apps.

The existing MGU Store builds the app using the BMW SDK on the head unit. The USB source includes the app and its build files. It does not install any additional tools.

## First check

- Leave **Demo data** off and **DME read-only polling** on. Check the RPM at idle with the car parked. **DME LIVE** indicates recent diagnostic data. Some individual channels can still be unavailable. **DME WAITING** means the app is waiting for fresh readings.
- **DME UNAVAILABLE** means the build could not use the head unit's diagnostic interface. Only available vehicle broadcasts are shown. A double dash means a reading is unavailable. Missing readings stay empty in the CSV.
- Use **Quick setup** to change pressure units, alert thresholds, cylinder count or recording rate. **Demo data** pauses diagnostic polling and labels simulated logs separately.
- **Fuel & Turbo** shows actual and target rail pressure and lambda, low-side pressure, wastegate position or duty, intake temperatures and boost. The difference between actual and target boost requires paired, recent readings. Gauge pressures from the DME also require a barometer reading.
- The six cylinder values are **ignition angles**. The knock flag and mean retard apply to the engine as a whole. This version has no confirmed S58 per-cylinder knock correction data. Power is an estimate from torque and engine speed.
- Use **Logs → Start log** to record and **Stop log** to save. The graph covers 30 seconds. CSV files in the app's `logs` directory include data sources and sample ages. A higher CSV rate can repeat readings between ECU replies.

## If the app is missing

Look for **ProTuning** in the Store. If you see 1.0.0, check the source and branch. For USB, look for the USB entry and confirm there is no extra folder above `mgu-repo`. A pending iDrive 8 installation needs a head unit restart. For a failed install, check the source or installer error in MGU Store. Keep a photo of the error and app version for troubleshooting.

## Build and credits

This update was tested with simulated sensor replies and an offline iDrive 8 renderer. Installation and available channels depend on the car's firmware and DME.

Based on ProTuning 1.0.0 and SparkLine 0.9.0, using the [MGU App Kit](https://github.com/cauliflowermossgrape/idrive7-apps). Barlow Condensed uses the SIL Open Font License. See `NOTICE` for license terms.

[MGU Store installation](https://github.com/robertnisipeanu/mgu-store) · [MGU source layout](https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md) · [DME8FF_R diagnostic catalogue](https://emdzej.github.io/ediabasx-docs-sgbd/sgbd/dme8ff_r/)
