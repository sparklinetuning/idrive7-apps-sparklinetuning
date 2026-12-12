# SparkLine Performance for iDrive 7

Replace `apps/sparkline_monitor/` in the SparkLine GitHub repo with the folder from the update. Refresh the repo in MGU Store and install SparkLine Performance 0.9.0. The Store uses the SDK from the head unit to build the app.

DME polling starts when SparkLine is visible with Demo off. The first 0.9.0 launch switches the previous polling setting to On. The Settings page keeps any later change to that setting and displays the number of current DME readings and the last request result.

The app reads BMW DME values through the iDrive diagnostic link. It also tries compatible OBD readings for boost, IAT, fuel pressure and lambda when the BMW identifiers do not answer. The boost delta uses recent charge-pressure and target readings. Gauge boost uses the reported ambient pressure. The knock row shows cylinder ignition angles, with the DME knock flag and mean retard in the header. Individual-cylinder retard remains unavailable through the supported DIDs.

The Logs page can save a CSV with measurements, their sources and ages, and the DME connection status. Channels depend on which values the car's DME returns. The source references are [Live Data](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/live_data), [M Vitals](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/car_vitals) and the [DME8FF_R diagnostic catalogue](https://emdzej.github.io/ediabasx-docs-sgbd/sgbd/dme8ff_r/).
