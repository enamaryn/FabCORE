# Using FabCore

This guide presents FabCore’s screens and everyday workshop tasks. To install FabCore, see the [installation guide](installation.md). *[Version française](../fr/utilisation.md).*

What you can do depends on your **role** and on each **machine**: a missing or greyed-out button means the action is not allowed or not supported. The [compatibility matrix](../../COMPATIBILITY.md) (in French) details what each connector does.

## Finding your way

The side menu opens the screens below. On phones, the bottom bar offers **Workshop** (overview), **Machines**, **Alerts** and **More**, which opens the other screens:

| Screen | Content |
| --- | --- |
| **Overview** | Workshop status, running machines, latest history events |
| **Machines** | The whole fleet, as cards or a list, filterable by status, and each machine page |
| **Cameras** | Wall of the cameras your account may watch |
| **Library** | Files kept in FabCore, ready to send to a machine |
| **History** | Past jobs and events |
| **Alerts** | Workshop alerts, with an unread badge |
| **Projects** | Kanban of creative projects, from idea to deliverable |
| **Production** | Schedule of jobs to produce, per machine |

The **Account and settings** menu holds the language (French or English), the theme (dark, light or system, kept on every device the account signs in from), **Security · 2FA**, the installed version and, for administrators, **Diagnostics**, **Audit log**, **Notifications**, accounts and the **Setup wizard** (also listed under **More** on phones). Another role opening one of these screens from a link sees “Administrator-only screen”. Screens update by themselves: no need to reload the page.

FabCore can be installed as an app on a phone or computer (PWA): choose “Install” in the browser or, on iPhone, **Share → Add to Home Screen**.

![Workshop overview with four machines, two printing and one in error](../images/en/vue-ensemble.webp)

<img src="../images/en/mobile-parc.webp" alt="Workshop overview on a phone with the bottom navigation bar" width="260">

## Roles

| Role | Can |
| --- | --- |
| **Observer** | View everything: fleet, machine pages, permitted cameras, files, history. No action on machines. |
| **Operator** | On the machines assigned to them, and for the command types ticked by the administrator: pause, resume, stop, start, heating, moves, files. The software emergency stop is always allowed on their machines. |
| **Administrator** | Everything, including the fleet, accounts, notifications, G-code console, Klipper configuration and logs. |

## Monitoring the fleet

**Overview** and **Machines** show each machine with its status (ready, printing, paused, done, error, offline), temperatures, file and progress. Switch between **Cards** and **List**; the browser remembers your choice. On **Machines**, the **Status** menu shows only the machines in the chosen status. Laser machines show no nozzle or bed.

Administrators open the **Connector catalog** from **Machines**: each family (filament, laser, resin, CNC) lists the supported machines, their local network protocol, their maturity (experimental, partial, validated) and their capabilities. **Add a machine of this type** opens that connector's form directly. Resin and CNC have no validated connector yet and stay unavailable.

During a job, FabCore shows elapsed time and time remaining. Time remaining comes from the machine when it reports it; otherwise FabCore estimates it from 5 % progress, marked “≈”. A value the machine does not report is shown as a dash: FabCore never makes up a measurement.

![Fleet list view: status, file, progress, time and temperatures of each machine](../images/en/parc-liste.webp)

## The machine page

Click a machine to open its page.

![Page of a printing machine: progress, commands, software emergency stop, camera and temperatures](../images/en/fiche-machine.webp)

- **Machine view**: camera, filaments, current job, temperatures and available controls.
- **Commands**: **Pause**, **Resume**, **Stop**. Stopping asks for confirmation. If the machine does not confirm, FabCore says so and **never** resends the command on its own: check the machine before trying again.
- **Software emergency stop**: available depending on the machine. It relies on the network and firmware and **does not replace** the physical emergency stop button.
- **Controls**: light, fans, temperature targets, moves and homing, depending on the connector. **Off** sets a heater to zero. Moves are refused while printing or paused.
- **Filaments**: AMS (Bambu Lab) or CANVAS (Elegoo) slots with material and colour. For a machine without a module, an administrator can **Set spool** by hand; this information does not act on the machine.
- **Machine files**: list per storage, **Download**, **View**, **Transfer** to another machine and **Start**. Starting asks for confirmation.
- **Console** (administrator, depending on the machine: Klipper, OctoPrint, Longer Ray5…): send a G-code command and read the replies. During a job, any command other than a status query asks for confirmation.
- **Configuration** and **Tramming** (administrator, Klipper): edit `printer.cfg`, confirmed restart, 4-point probing and bed flatness map.
- **Machine logs** (administrator): exchanges with the machine, to understand a disconnection or a refusal.

Administrators change the address, access code or name in **Machine settings**. Leaving the code empty keeps the one already saved.

![Files tab of a machine: inventory per storage with View, Download and Transfer](../images/en/fichiers-machine.webp)

## Cameras

On the machine page the camera shows a preview; **Open camera** starts the live stream. The **Cameras** screen gathers every camera your account may watch: open one live stream or **All live**. The number of simultaneous streams is limited to protect the server.

- **Full screen** on desktop, **Full page** on iPhone.
- The live stream reconnects by itself after a drop and resumes when the machine comes back.
- If your account is allowed to, **Light on** or **All lights on** turns on the machine light and opens the live stream.
- A camera your account may not watch is shown as such, distinct from a broken or missing camera.

## Files and library

The **Library** keeps files in FabCore, independently of machines: G-code (`.gcode`, `.gco`, `.g`), Prusa binary G-code (`.bgcode`), sliced Bambu Lab projects (`.3mf`), GRBL laser files (`.gc`, `.nc`) and source 3D models (`.stl`, `.3mf` with geometry).

1. **Add** a file and choose its machine type (3D printing or laser).
2. **Send to a machine**: pick **one** compatible machine and, if needed, the destination file name. Sending starts nothing.
3. When the copy ends: **Do not start**, or tick the confirmation then **Start the job** if the machine is ready.

FabCore copies the file as is, without re-slicing it: make sure it was prepared for this machine, nozzle and material. Maximum size: 512 MB per file.

A **3D model** (`.stl`, or a `.3mf` holding a mesh) is read when added: FabCore shows its triangle count and refuses a damaged STL. It cannot be sent as is: it must first be sliced for a machine, by FabCore’s optional local slicing. A `.3mf` that only holds G-code is marked **Already sliced**: it can be sent to a compatible machine, but only the source model can be prepared for another machine. A post-processing script declared in the archive is flagged and never run.

![Library with two G-code files ready to send to a machine](../images/en/bibliotheque.webp)

**View** opens G-code in the layer viewer (mouse wheel to zoom, drag to pan). During a Klipper or OctoPrint job, live follow jumps to the current layer and colours the part already printed; tick **Follow the current layer** to resume following.

### Preparing a model for a machine

If local slicing is installed on the server, a 3D model in the library offers **Prepare for a machine** (administrator, or an operator allowed to manage files). Choose the printer and its nozzle (the search filters the list), the print setting, the material and the supports. Under **Strength**, you can change the infill, its pattern, the number of walls and of solid top and bottom layers; an empty field keeps the value of the chosen setting. FabCore remembers your last choice for each printer in this browser.

**Slice** runs OrcaSlicer in the background: you can close the window, slicing continues and the library shows that it is running. Only one slicing job runs at a time for the whole workshop; the person who started it or an administrator can cancel it. When it finishes, the output file is saved to the library with the source model, the printer, the material and OrcaSlicer’s estimates (print time, material, layers). Bambu Lab printers get a `.gcode.3mf`, others a G-code file, which **View** lets you check.

Slicing never sends or starts anything. Then use **Send to a machine**, and start the job from the machine. By default, the part is centred automatically on the bed, without reorienting it.

To place it yourself, choose **By hand, on the 3D bed view**:

- drag a part to move it; dragging elsewhere turns the view, and the wheel or a pinch zooms;
- **Turn 15°** and **Tip over 90°** change the orientation; **Lay on a face**, then a click on a face, lays the part on that face;
- the X, Y and Scale fields offer the same settings from the keyboard;
- **Add a copy** and **Add another model** fill the bed, up to 50 parts.

With supports, **Support material** prints them in another material, for example a support material that is easy to remove. Choose **All the support in this material**, or **Only the layers touching the part** to reduce material changes. This needs a multi-material printer (AMS, CANVAS, MMU…): at start, FabCore asks which spool to use for each material when the machine allows it. The result shows the number of material changes.

A part that goes beyond the bed turns red and blocks slicing. OrcaSlicer keeps this placement exactly. It does not reorient anything: turn supports on if a part rests on a small surface.

## History

**History** keeps what FabCore observes, even with the browser closed:

- **Jobs**: machine, file, start, end, duration and outcome (finished, failed, stopped, interrupted);
- **Events**: status changes, alerts and commands sent from FabCore, with the account that requested them.

Filter by machine, period (24 hours, 7 days, 30 days), outcome or text.

![Job history: running, finished and failed](../images/en/historique.webp)

## Alerts and notifications

FabCore watches the fleet continuously and raises an alert when a job finishes, a machine reports an error, goes offline and comes back, a temperature drifts from its target, or an unrequested pause needs attention (filament runout, open door…).

- The **Alerts** screen gathers them for your machines. **Mark all as read** only affects your account.
- **Choose my alerts**: the types and machines you want to see and receive.
- **Notifications on this device**: receive alerts on your phone or computer, even with FabCore closed. FabCore must be served over HTTPS; on iPhone or iPad, add FabCore to the Home Screen first.
- Administrators set up ntfy and email (SMTP) in **Notifications**, choose the language of outgoing messages and, under **Alerts sent**, which types and machines go through each channel.

![Alerts screen: job finished and error, with the delivery result](../images/en/alertes.webp)

## Projects and production

**Projects** follows a creative project or a customer request through five stages: Ideas, Scope, Design, Prototype, Finished creation. A card keeps the brief, customer, due date, a checklist, links and the **jobs** to produce (quantity, material, file, estimated duration, planned machine).

**Production** shows these jobs, plus jobs created directly, on a schedule per machine, by day or week. Overlaps are flagged. Tracking “to do, done, cancelled” is manual.

![Creative projects Kanban in five stages](../images/en/projets.webp)

![Production schedule per machine over one day](../images/en/production.webp)

The schedule is a **forecast**: moving a slot or assigning a machine **sends no file and starts no machine**.

## Managing accounts

The **Accounts and access** screen opens from **Account and settings → Accounts and access**. There the administrator:

- **invites a user**: a single-use link valid for 72 hours, emailed if SMTP is configured, otherwise shown once;
- sets each account’s **role**, **machines** or **machine groups**, the operator’s **command types**, and the cameras visible per account;
- disables an account, sends a new-password link (24 hours) or removes a 2FA;
- configures **Pocket ID sign-in** and the sign-in mode.

A change of rights applies at once, including to open sessions and camera streams.

![Accounts and access screen: creating an account with its role](../images/en/comptes-acces.webp)

The **Audit log** records sign-ins, settings changes and commands sent, with their author and outcome. **Diagnostics** helps understand an alert that did not arrive or a refused connection. None of these logs contains a password or access code.

## Everyday security

- Enable **2FA** on every local account and keep the recovery codes away from your phone.
- Never share a LAN access code, an API key or a screenshot showing a QR code.
- Do not expose FabCore directly to the Internet: use a VPN or an HTTPS reverse proxy.
- Remote control does not replace being there: check the machine before restarting an interrupted job.
