# SparkLine Performance 1.0.0

SparkLine Performance opens from the car's app menu on iDrive 7 and iDrive 8. **E30 Cluster** is a new page that uses the approved layout on the centre display. The driver-display option sends a smaller live E30 view to the cluster's centre area.

## Update from GitHub

1. Merge this folder at `apps/sparkline_monitor/` on the `main` branch of the SparkLine repository. The app ID is `sparkline_monitor`, so the Store offers it as an update.
2. In MGU Store, set the SparkLine source to follow **main**. Select **Settings → Check now**, then **SparkLine Performance 1.0.0 → Update** or **Install**.
3. On iDrive 8, select **Settings → Restart head unit** after installation finishes. Open **SparkLine Performance** from the car's apps.

The Store builds the app with the SDK on the head unit. [SparkLine GitHub source](https://github.com/sparklinetuning/idrive7-apps-sparklinetuning) · [MGU Store publishing formats](https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md)

## E30 on the driver display

Open **E30 Cluster** in SparkLine and choose **Driver display on**. The native **Page action** button also toggles it while the E30 page is open.

- **iDrive 8.** With **Cluster renderer** installed from the existing MGU Store, use the steering-wheel display controls to select **Cluster renderer** in the driver-display widget menu. The E30 dials fit within the centre widget area. The full-window design is on the centre screen. The public renderer exposes full-panel drawing on iDrive 7 and a centre widget on iDrive 8.
- **iDrive 7.** The same control uses the centre Map view where the installed renderer offers it.
- Choose **Driver display off** to release the widget. It also hides when speed or RPM goes stale. Demo readings stay on the centre display.

The widget is a supplemental view. The factory cluster is the reference for speed and warnings. SparkLine reads the main-beam state when available. The other E30 lamp graphics are inactive artwork. [Cluster renderer targets and widget selection](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/README.md#idrive-8)

## Readings

| Page | Channels |
| --- | --- |
| Dashboard | RPM, torque, estimated power, actual and target boost, boost delta and peaks, temperatures, ignition angles by cylinder, knock flag and mean retard |
| Fuel & Turbo | IAT, rail pressure and target, low-side fuel pressure, lambda and target, wastegate position or duty, boost and temperatures |
| Logs | Live readings, peaks, sample ages and a CSV in the app's data folder |
| E30 Cluster | Road speed, RPM, gear, tank level, coolant, odometer, SparkLine session trip and instantaneous consumption |

The app subscribes to vehicle data and refreshes getters while the relevant view is in use. DME readings use allowlisted read requests. Missing or expired values are blank or marked with dashes. Boost actual minus target requires fresh, paired charge-pressure readings. The sport-display estimate can fill in actual boost where available. The ignition-angle tiles show six cylinders by default on the G80. The references expose engine-wide knock values and individual ignition angles. Individual-cylinder knock retard is unavailable through the verified signal set.

The session trip counts distance while SparkLine receives road speed. Instantaneous consumption requires a fresh fuel-flow reading and road speed of at least 8 km/h. Engine and vehicle signals depend on the car's firmware and DME.

## Build verification

The SparkLine repository's builder was exercised offline for both HMI layouts. The application was replayed with simulated vehicle data and diagnostic replies, and the widget was exercised against a local renderer-protocol fixture. Installation and channel availability on the target G80 require its own head unit and DME.

GitHub references: [iDrive 8 Car Data](https://github.com/IterioDev/car-apps/tree/main/apps/iteriodev_cardash) · [Live Data](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/live_data) · [M Vitals](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/car_vitals) · [DME8FF_R catalogue](https://emdzej.github.io/ediabasx-docs-sgbd/sgbd/dme8ff_r/)
