<p align="center"><img src="desktop/tray.png" width="96" height="96" alt="SmartDeck"></p>

# SmartDeck

Turn an ESP32 touchscreen and a rotary dial into a shortcut deck for your editing desk. Scrub a composition in After Effects, cut in Premiere Pro, or start an OBS recording from the same device. Build your layout in the desktop editor and send it to the deck over USB.

<p>
  <a href="https://github.com/ozancs/smartdeck/releases/download/v2.6.6/Smart.Deck.Setup.2.6.6.exe"><img src="docs/download-windows.svg" alt="Download for Windows x64 (EXE)" width="204" height="52"></a>
  <a href="https://github.com/ozancs/smartdeck/releases/download/v2.6.6/SmartDeck-2.6.6-macOS-arm64.dmg"><img src="docs/download-mac.svg" alt="Download for macOS Apple Silicon (DMG)" width="204" height="52"></a>
</p>

![SmartDeck editor with a rotary dial and eighteen application logos in a six-column, three-row grid](docs/editor.png)

## What you can do

- **Jog the timeline.** Turn the dial slowly to step a frame at a time or spin it to move faster. In After Effects, the optional jog bridge moves the playhead directly in the active composition.
- **See when OBS is recording.** Start or stop recording and streaming from the deck. The dial lights red for recording and green for streaming, including when you start them in OBS.
- **Switch layouts with your apps.** After Effects, Premiere Pro and OBS each have a starter page. Assign a page to an application to bring its controls up automatically when you switch windows.
- **Build a key around a task.** Choose from 13 action types, including shortcuts, timers, text, app launchers and mouse actions. Chain actions and delays together to run a sequence with one tap.
- **Make the deck yours.** Drag keys into place, use an Iconify symbol or crop your own image, and set the dial color for each page. Right-click a key to test it before uploading.

![After Effects, Premiere Pro and OBS Studio pages in SmartDeck](docs/studio-controls.png)

## Get started

1. Install SmartDeck from the release above. On Windows, run the EXE. On an Apple Silicon Mac, open the DMG, drag Smart Deck to Applications and grant Accessibility permission for shortcuts. The Mac build is ad-hoc signed and has not been notarized by Apple.
2. Connect the display over USB. For a new board, choose **Install Firmware**, select the exact display model and serial port, then flash it. Keep the device plugged in until flashing finishes.
3. Click the plug icon beside the connection status and select the port for your SmartDeck. Click it again to disconnect. Other serial ports stay available for your tools. If the connected firmware is older or does not report its version, the connection bar shows the bundled version. Choose **Install Firmware** and select your exact display model to update.
4. Open a starter page, configure a key and upload the layout over USB. If you already have a deck, **Presets → Add studio pages** appends the three starter pages to your existing layout.

### Screensaver and deck labels (desktop 2.8.0, firmware 4.3.0)

Install firmware **4.3.0** over USB once. Under **Settings → Device**, turn on **Screen Sleep (Dim)** and choose an inactivity time. Deep sleep switches the display off entirely.

Open **Settings → Screensaver** to preview the clock style, size, 12/24-hour format, background, date and weather text colours. The clock and date use the PC's local time when the deck connects. Set a city under **Weather** for real conditions. The preview uses sample weather until data arrives.

Under **Deck pages**, uncheck **Show deck title** or **Show page name** independently. These switches apply across all pages, including when screen sleep is disabled. Page names and editor tabs are preserved.

Choose **Apply** or **Done** to save. Changes sync over USB or Wi-Fi and persist on the deck. Offline changes sync on the next connection.

### JC8048W550 Wi-Fi (firmware 4.2.0 or newer)

Use a desktop build and JC8048W550 firmware built from this revision. The board needs power and SmartDeck must be running on the PC. The PC can use Ethernet. Use a trusted network that allows direct device communication.

1. Flash the **JC8048W550** firmware via USB. Connect with the plug icon and select the deck's COM port.
2. Open **Wi-Fi**, enter the 2.4 GHz network name and password, then choose **Pair and restart deck**. This replaces any previous pairing. The board saves these settings in its flash memory. The app stores a pairing key using Electron secure storage.
3. Wait for **Wi-Fi** beside the connected device name. Test a button and the dial. You can now power the deck independently. The app searches again on startup and after a lost connection. Settings and icon uploads use the selected connection.
4. For USB fallback, plug the deck back in, open **Wi-Fi → Use USB** and select its port. This pauses wireless reconnection until **Connect Wi-Fi** or the next app launch. Firmware installation still requires USB. To clear the network settings and pairing key, use **Forget pairing** while connected by USB.

If broadcast discovery fails or the deck is on another subnet, open **Wi-Fi**, enter the **Deck IPv4 address** from your router and click **Connect Wi-Fi**. The app remembers the address. Clear it and reconnect to restore automatic discovery. Discovery uses IPv4 broadcast on UDP 43851 and the PC connects to TCP 43851 on the deck. No internet service or router port forwarding is required. Re-pair over USB to change networks. Only one deck pairing is stored per desktop profile.

<details>
<summary>Set up timeline jog, OBS feedback and device diagnostics</summary>

- **Timeline jog.** In knob settings, choose **Jog by frame (active editor)** for both directions. In Premiere Pro and DaVinci Resolve, focus the timeline and use the default frame shortcuts. Add **Jog / Zoom** from the After Effects preset to switch the dial between frames and zoom.
- **After Effects.** Download the JSX file from the release. In After Effects, enable **Allow Scripts to Write Files and Access Network** and choose **File → Scripts → Run Script File**. Run the bridge once per session, then open a composition.
- **OBS Studio.** Enable the WebSocket server in OBS. In SmartDeck, open **Studio**, enter the local server port and password, and connect. Add **Record** or **Stream** from the OBS preset.
- **Diagnostics.** Choose **Studio → Read device** to check the CPU, free memory, SD card and uptime. Tap a key to identify it, or turn the dial and select **Zero angle here** to check relative rotation.

</details>

## Build the hardware

The original build uses a **Guition JC8048W550** 5-inch display, an AS5600 magnetic encoder and a 16-LED NeoPixel ring. The printable enclosure fits this board. The desktop app includes firmware for ten display profiles, with the additional profiles marked experimental in the display reference.

[Assembly and wiring](SmartDeck_Assembly_Guide.md) · [Printable parts](3d_print_files) · [Display models and pinouts](docs/displays.md)

![SmartDeck enclosure showing the display wiring and encoder](docs/enclosure.jpg)

<details>
<summary>Parts list and supplier links</summary>

| Part | Description | Link |
|------|-------------|------|
| **Guition JC8048W550** | 5" ESP32-S3 Capacitive Display (Main unit) | [AliExpress](https://www.aliexpress.us/item/3256806529267135.html) |
| **AS5600 Magnetic Encoder** | Rotary encoder module with magnet included | [AliExpress](https://tr.aliexpress.com/item/1005009252608246.html) |
| **NeoPixel RGB LED Ring** | 16-LED WS2812 ring (53mm inner, 66mm outer) | [AliExpress](https://tr.aliexpress.com/item/33039423907.html) |
| **25×52×15 Ball Bearing** | Deep-groove ball bearing for smooth rotation | [Link](https://simmering.pl/en/deep-groove-ball-bearings/28183-6205-zz-nectech-25x52x15-deep-groove-ball-bearing.html) |
| **6×3mm Neodymium Magnets** | Round magnets for encoder (80-150 pcs) | [Temu](https://www.temu.com/tr/80-150pcs-6x3mm-round-magnets-strong-neodymium--mini-refrigerator-whiteboard-magnets-durable-metal-construction-for-office-kitchen-fridge-organization-magnets-for-fridge-kitchen-accessories-sleek-metallic---magnets-g-601101415928711.html) |
| **1.25mm to Dupont Cable** | 4-pin cable for 5V, GND, external pins (2 pcs) | [AliExpress](https://tr.aliexpress.com/item/1005006621865408.html) |
| **90° USB-C Adapter** | Right-angle Type-C male to female (40Gbps preferred) | [AliExpress](https://tr.aliexpress.com/item/1005006997812852.html) |
| **Screws** | Assorted screws for assembly | [Temu](https://www.temu.com/goods.html?_bg_fs=1&goods_id=601099519474986&sku_id=17592228808109) / [AliExpress](https://www.aliexpress.us/item/3256804422855415.html) |
| **Cables & Wires** | General-purpose wires for connections | — |
| **Soldering Iron** | For wiring and assembly | — |
| **Tape** | Insulation tape for cable management | — |

</details>

## Development

<a id="add-an-application"></a>
For the desktop source, local builds, custom application presets and new display profiles, see the [developer guide](docs/development.md).

[Report an issue](https://github.com/ozancs/smartdeck/issues) · [License](LICENSE)
