# Camera Timeline Card

A horizontal, zoomable event timeline for your cameras in Home Assistant. See at a glance when someone was at the door, a car pulled in, or the cat crossed the garden, across all cameras.

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Minski87&repository=camera-timeline-card&category=plugin)

![Camera timeline in dark mode](images/dark.png)

## Features

- Works with any camera brand that provides `binary_sensor` or `event` entities for its detections
- Finds the sensors of a camera by itself when they belong to the same device
- Shows motion, person, vehicle, animal, package and doorbell events
- Swipe, drag or use the mouse wheel to browse, zoom from hours to minutes
- Compact mode for overview dashboards
- Follows your theme, language (English, German) and 12/24-hour setting
- Visual editor, no other cards required

The card shows **when** something happened. It does not play recordings. Tapping an event offers the camera's more-info dialog.

![Compact mode in light mode](images/compact.png)

## Installation

1. Select the button above, or go to **Settings** > **Marketplace**, choose **Add from link** and enter the address of this repository. On Home Assistant 2026.10 or older, add it in HACS as a custom repository of type *Dashboard*.
2. Install **Camera Timeline Card** and reload the browser.
3. Edit a dashboard, add a card and search for *Camera Timeline Card*.

Manual: copy `dist/camera-timeline-card.js` to `/config/www/` and add `/local/camera-timeline-card.js` as a JavaScript module under **Settings** > **Dashboards** > **Resources**.

## Configuration

The shortest version. The card looks for the sensors of each camera's device:

```yaml
type: custom:camera-timeline-card
cameras:
  - camera: camera.front_door
  - camera: camera.driveway
```

With your own choice of sensors:

```yaml
type: custom:camera-timeline-card
title: Cameras
days: 2
cameras:
  - camera: camera.front_door
    name: Front door
    color: "#ef9a9a"
    motion: binary_sensor.front_door_motion
    person: binary_sensor.front_door_person
    ding: event.front_door_ding
  - camera: camera.driveway
    vehicle:
      - binary_sensor.driveway_car
      - binary_sensor.driveway_truck
```

### Card options

| Option | Default | Description |
| --- | --- | --- |
| `cameras` | required | List of cameras, see below |
| `title` | Camera timeline | Card title |
| `icon` | `mdi:timeline-clock-outline` | Card icon |
| `days` | `2` | Days to show, 1 to 7 |
| `zoom` | `3` | Initial zoom, 0 (far) to 5 (near) |
| `compact` | `false` | Timeline only; tapping an event opens the camera |
| `glass` | `false` | Translucent, blurred background |
| `max_events` | `60` | Maximum number of events in the list |
| `more_path` | | Dashboard path; adds an "All" button, for example from a compact card to a full page |
| `types` | | Override label, icon or color of a type, see below |

### Camera options

| Option | Description |
| --- | --- |
| `camera` | Camera entity; used for the name and the more-info dialog |
| `name` | Display name |
| `color` | Color of the camera's dot |
| `motion`, `person`, `vehicle`, `animal`, `package`, `ding` | One or more `binary_sensor` or `event` entities of this type |
| `entities` | Alternative: list of `entity` and `type` pairs |

As soon as you name one sensor for a camera, automatic detection is off for that camera.

### Change the look of a type

```yaml
types:
  animal:
    label: Cat
    icon: mdi:cat
    color: "#8d6e63"
```

## Arlo cameras (Aarlo integration)

Aarlo reports what Arlo recognized as the `object_type` attribute of the "last recording" sensor, not as a separate sensor. To show persons, packages, vehicles or animals, create a template helper for each type: **Settings** > **Devices & services** > **Helpers** > **Create helper** > **Template** > **Binary sensor**.

```jinja
{% set e = 'sensor.aarlo_last_front_door' %}
{% set t = strptime(now().year ~ '-' ~ states(e), '%Y-%m-%d %H:%M', none) %}
{{ t is not none and state_attr(e, 'object_type') == 'Person'
   and -60 <= (now() - t.replace(tzinfo=now().tzinfo)).total_seconds() < 120 }}
```

Replace the entity ID and use `Person`, `Package`, `Vehicle` or `Animal`. The template expects the sensor state to look like `12-31 22:10`. Then add the motion sensor and the new helpers to the camera in the card:

```yaml
cameras:
  - camera: camera.aarlo_front_door
    motion: binary_sensor.aarlo_motion_front_door
    person: binary_sensor.front_door_person
```

The helper stays on for about two minutes after a recording, so the length shown in the timeline is not how long someone was there.

## Good to know

- The data comes from the Home Assistant recorder. Sensors excluded from the recorder do not appear, and nothing is shown beyond its retention period (10 days by default).
- `event` entities have no duration and are drawn with a length of 10 seconds.
- Automatic detection goes by entity ID, translation key and device class. If it picks the wrong type, name the sensors yourself.
- Times are shown in the time zone of the browser.

## Contributing

Issues and pull requests are welcome. Translations live in the `I18N` object at the top of `dist/camera-timeline-card.js`. There is no build step.

## License

Copyright (C) 2026 Minski87

[GPL-3.0-or-later](LICENSE). You may use, change and share this card. If you distribute a modified version, it must stay under the same license and its source code must be available.
