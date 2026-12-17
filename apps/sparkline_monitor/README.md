# SparkLine Performance 1.0.3

SparkLine Performance opens from the car's app menu on iDrive 7 and iDrive 8. **E30 Cluster** shows the classic gauge layout on the centre display. The driver-display option sends a smaller live E30 view to the cluster's centre area.

## E30 face

The reference face uses silver rings, ivory scales, orange needles, mechanical-style odometer and trip digits, and a slim lamp strip. The centre display draws the gauges on black. The driver widget composites the gauges with straight alpha so the display shows through around the dials and between them.

## Update from GitHub

1. Merge this folder at `apps/sparkline_monitor/` on the `main` branch of the SparkLine repository. The app ID is `sparkline_monitor`, so the Store offers it as an update.
2. In MGU Store, set the SparkLine source to follow **main**. Select **Settings → Check now**, then **SparkLine Performance 1.0.3 → Update** or **Install**.
3. The update declares **Cluster renderer 0.9.8 or newer** as a dependency. It comes from the `robertnisipeanu/idrive-apps` source. If the Store cannot find the dependency, check that this source is listed in **Sources**.
4. On iDrive 8, select **Settings → Restart head unit** after installation finishes. Open **SparkLine Performance** from the car's apps.

The Store builds the app with the SDK on the head unit. [SparkLine GitHub source](https://github.com/sparklinetuning/idrive7-apps-sparklinetuning) · [MGU Store publishing formats](https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md)

## E30 on the driver display

Open **E30 Cluster** in SparkLine and choose **Driver display on**. Where the **Page action** button appears, it also toggles the widget while the E30 page is open.

- **iDrive 8.** Select **Cluster renderer** in the driver-display widget menu with the steering-wheel controls. **Size · Wide** uses the renderer's documented 1140 × 480 placement on the standard 2240 × 896 canvas. Use **Size · Compact** on the E30 page if a BMW layout clips the outer dials. The driver display keeps the BMW gauges and applies its own widget bounds. The centre screen shows the E30 face as its main view.
- **iDrive 7.** The same control uses the centre Map view where the installed renderer offers it.
- Choose **Driver display off** to release the widget. It also hides when speed or RPM goes stale. Demo readings stay on the centre display.

The widget is a supplemental view. The factory cluster is the reference for speed and warnings. SparkLine reads the main-beam state when available. The other E30 lamp graphics are inactive artwork. [Cluster renderer targets and widget selection](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/README.md#idrive-8)

| Status in SparkLine | Meaning |
| --- | --- |
| Cluster renderer offline · check MGU Store | The renderer socket is unavailable. SparkLine keeps retrying. Check the renderer's installation status and finish any pending head-unit restart. |
| Cluster renderer timed out · retrying | The service failed to finish its handshake. SparkLine closes the connection and retries. |
| Waiting for road speed and RPM | The display is waiting for fresh vehicle data. |
| Select Cluster renderer on the driver display | The renderer accepted the widget. Select its entry with the steering-wheel display controls. |
| Driver display active | The renderer confirmed the widget is shown. |

## Readings

| Page | Channels |
| --- | --- |
| Dashboard | RPM, torque, estimated power, actual and target boost, boost delta and peaks, temperatures, actual timing and knock retard separately by cylinder, plus the engine knock flag and mean retard |
| Fuel & Turbo | IAT, rail pressure and target, low-side fuel pressure, lambda and target, wastegate position or duty, boost and temperatures |
| Logs | Live readings, peaks, sample ages and a CSV in the app's data folder |
| E30 Cluster | Road speed, RPM, gear, tank level, coolant, odometer, SparkLine session trip and instantaneous consumption |

The app subscribes to vehicle data and refreshes getters while the relevant view is in use. DME readings use allowlisted read requests. Missing or expired values are blank or marked with dashes. Boost actual minus target requires fresh, paired charge-pressure readings. The sport-display estimate can fill in actual boost where available. Each cylinder tile has a dedicated **Retard** field and an **Actual timing** field. The verified DME8FF_R channels supply actual cylinder angles, the knock flag and the mean retard. When the feed has no individual retard measurement, SparkLine shows a dash in that field. [Upstream note on per-cylinder correction](https://github.com/cauliflowermossgrape/idrive7-apps/issues/16)

The session trip counts distance while SparkLine receives road speed. Instantaneous consumption requires a fresh fuel-flow reading and road speed of at least 8 km/h. Engine and vehicle signals depend on the car's firmware and DME.

## Build verification

Offline verification covers both HMI layouts, the Store's dependency metadata, the centre-screen drawing commands, and driver-widget transparency, sizing, connection and stale-data handling. The previous release was seen running on the G80. On-car verification of this release is pending.

GitHub and diagnostic references [Cluster renderer JavaScript gauge example](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/js/example_gauges.js) · [Bimmer Lab Cluster Themes](https://github.com/bimmer-lab/apps/tree/main/apps/cluster_themes) · [iDrive 8 Car Data](https://github.com/IterioDev/car-apps/tree/main/apps/iteriodev_cardash) · [Live Data](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/live_data) · [M Vitals](https://github.com/cauliflowermossgrape/idrive7-apps/tree/main/apps/car_vitals) · [DME8FF_R catalogue](https://emdzej.github.io/ediabasx-docs-sgbd/sgbd/dme8ff_r/)
