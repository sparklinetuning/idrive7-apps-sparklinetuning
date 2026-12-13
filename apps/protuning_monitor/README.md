# ProTuning 1.0.0 for BMW iDrive 7

Copy `apps/protuning_monitor/` into the repository you already use for SparkLine in MGU Store. Refresh that source in MGU Store and install **ProTuning**. The repository build uses the head unit’s BMW SDK. ProTuning has its own app ID, settings and CSV directory.

- **Dashboard** shows engine speed, estimated power, torque, intake temperature, actual and target boost, their difference, and session peaks. The cylinder row supports 4, 6 and 8 cylinders.
- **Fuel & Turbo** shows actual and target rail pressure and lambda, low-side fuel pressure, wastegate position or duty, boost, and temperatures.
- **Logs** shows a 30-second trend and records CSV files in the app’s `logs` directory. Press **Start log** and **Stop log** on the page or use the native log action while viewing Logs. The CSV includes the readings, sources and sample ages available from the DME.
- **Settings** controls units, cylinder layout, alert thresholds, CSV rate, Demo and read-only DME polling. Demo defaults to Off and pauses DME polling when enabled. DME polling runs while ProTuning is visible.

The SparkLine 0.9.0 telemetry source provides per-cylinder ignition angles, the DME’s overall knock flag and mean retard. Channel availability depends on the DME. The CSV keeps cylinder ignition angles and verified corrections in separate columns. Unavailable readings display as `--` and produce empty CSV fields.

The bundled Barlow Condensed glyph atlases use the included SIL Open Font License.

Telemetry references [Live Data and M Vitals](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps) and the [DME8FF_R diagnostic catalogue](https://emdzej.github.io/ediabasx-docs-sgbd/sgbd/dme8ff_r/).
