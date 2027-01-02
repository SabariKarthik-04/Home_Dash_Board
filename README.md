# Home dashboard

A dashboard for a home server: server health, devices on your Wi-Fi, app links, daily tasks, a shared
calendar, notes and a home chat. It works on phones and desktops, in light and dark mode.

The server is plain JavaScript (Fastify). The pages are React, already built into `dist/`, so the
machine that runs the dashboard never has to build anything.

## Run it

Needs Node.js 22.13 or newer. It stores data in a local SQLite file unless you connect MySQL.

```sh
npm install --omit=dev
npm start          # http://<server-ip>:3000
```

**Register your own account first.** The first account becomes the admin. Everyone who registers
after that waits on the Users page until an admin approves them.

## Run it on an Android phone (Termux)

```sh
pkg install nodejs-lts git
npm install --omit=dev
termux-wake-lock   # keeps it running with the screen off
npm start
```

Also turn off battery optimisation for Termux in Android's settings.

Without anything else you get memory, storage, uptime, the devices on your Wi-Fi and a CPU estimate.
Android hides the rest from apps. Either of these brings more back, without root:

### Show CPU and MAC addresses (adb)

This lets Termux talk to the phone's own debugging service. You need Wi-Fi and Android 11 or newer.

1. Run `pkg install android-tools`.
2. In Android's settings, tap the build number seven times to unlock **Developer options**, then turn on **Wireless debugging**.
3. Put Termux and the settings side by side in split screen. Tap **Pair device with pairing code**, then run
   `adb pair 127.0.0.1:PORT` with the port shown there, and type the code.
4. Run `adb connect 127.0.0.1:PORT` with the port on the main Wireless debugging screen. It's a different number.
5. Check with `adb shell ip neigh`. It should list addresses. The dashboard picks it up within a minute.

After the phone restarts, turn Wireless debugging back on and repeat step 4.

Only do this on Wi-Fi you trust. adb gives whoever is paired a lot of control over the phone, so never share
the pairing code.

### Show the battery only (Termux:API)

Install the **Termux:API** app from the same place you got Termux, then run `pkg install termux-api`.

## Built-in apps

They're part of the dashboard, in the Apps section, so there is nothing extra to start.

- **File drop** shares files between everyone at home. They're kept in `data/files`; back that folder up, or set
  `FILES_DIR`. Uploads stop when less than 500 MB of storage would be left.
- **Shopping list** updates on everyone's screen within a few seconds.
- **Bills and expenses** records a bill as an expense when it's paid and moves it to its next due date.
  Deleting that payment makes the bill due again. Set `CURRENCY` if you don't use rupees.
- **Who's home** shows only people who chose their own phone there. It keeps the last time seen, not a history.
  Phones that sleep deeply can look away when they're not.
- **Internet monitor** connects to 1.1.1.1 and 8.8.8.8 once a minute and keeps 30 days of results. Speed tests use
  Cloudflare's service and up to 100 MB each, so they only run when someone asks, or every `SPEED_TEST_HOURS`.

## Phone and computer apps

The sign-in, register and account pages link to **Get the app** (`/app`), which offers the apps in `downloads/` and steps for
iPhones. The apps look for `myhome.local` on ports 8080 and 3000, then try every address on the network, and remember the
server you pick.

| App | Source | Build |
| --- | --- | --- |
| Android 7 and newer | [apps/android](apps/android/README.md) | `node apps/android/build.mjs` |
| Windows 10 and 11, 64-bit | [apps/desktop](apps/desktop/README.md) | `node apps/desktop/build.mjs` |

## nginx and names

With nginx on the same phone, people open the dashboard at `http://myhome.local:8080` and the TV remote at
`http://myhome.local:8080/remote/`. `http://remote.myhome.local:8080` works too, but not on Windows, which doesn't look up
`.local` names with more than one part. Use the `/remote/` address when adding the TV remote to the dashboard's apps.

1. Copy `nginx.conf.example` to `$PREFIX/etc/nginx/nginx.conf`, then run `nginx -t && nginx`.
2. Set `HOME_DOMAIN=myhome.local`, `LISTEN_HOST=127.0.0.1` and `TRUST_PROXY=1` in `.env`, then restart the dashboard.
3. Answer for the names: `nohup node mdns.mjs myhome remote.myhome > ~/mdns.log 2>&1 &`

## TV remote

`npm run start:all` also starts a remote for Android TVs and TV boxes on port 3001. Pairing uses a code shown
on the TV. See [apps/tv-remote](apps/tv-remote/README.md). It isn't part of the Docker setup.

## Run it with Docker

Compose starts the dashboard together with its own MySQL. You don't need Node.js or MySQL installed.

```sh
cp .env.example .env            # then set DB_PASSWORD, TZ and SERVER_IP
docker compose up -d --build
docker compose logs -f app      # shows "Database: MySQL, ..." when it is ready
```

- MySQL is only on an internal network shared with the dashboard. It has no open port.
- The first start creates the database with `DB_PASSWORD`. Changing it in `.env` later does not change it in MySQL.
- Data is in the `db-data` and `app-data` volumes. `docker compose down` keeps it; **`docker compose down -v` deletes it.**
- Back up: `docker compose exec -T db sh -c 'MYSQL_PWD=$MYSQL_PASSWORD mysqldump --no-tablespaces -uhomedash home_dashboard' > backup.sql`
- On the Apps page use the server's network address. `localhost` would mean the container itself.
- To show more disks, mount a folder from each one in `compose.yaml` and list them in `.env`, for example
  `DISKS='Server=/disks/server,Media=/disks/media'`.
- **MAC detection needs Docker on Linux.** Docker Desktop on Windows and Mac hides visitors' addresses, so
  people are recognised by a device code instead, and MACs are missing from the device list.

## Use MySQL or MariaDB without Docker

1. Create a database and a user for the dashboard:

   ```sql
   CREATE DATABASE home_dashboard CHARACTER SET utf8mb4;
   CREATE USER 'homedash'@'localhost' IDENTIFIED BY 'a-strong-password';
   GRANT ALL PRIVILEGES ON home_dashboard.* TO 'homedash'@'localhost';
   ```

   If MySQL runs on another machine, use the dashboard server's IP instead of `localhost`.
2. Copy `.env.example` to `.env` and fill in the `DB_` lines.
3. Restart. The terminal shows `Database: MySQL, ...` when it is connected. Tables are created for you.

MySQL starts empty: accounts and data in the SQLite file are not copied over, so register your admin account again.

## Settings

Set these in `.env`. See `.env.example`.

| Name | Default | Use |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | SQLite | MySQL or MariaDB connection |
| `DB_SSL_CA`, `DB_SSL`, `DB_TRUST_NETWORK` | off | How to connect when MySQL is on another machine. `.env.example` explains the choice. |
| `DATA_DIR` | `./data` | Folder for the SQLite file. Back this up if you use it. |
| `COOKIE_SECURE` | off | Set to `1` if people only reach the dashboard over https |
| `LISTEN_HOST` | `0.0.0.0` | Set to `127.0.0.1` when nginx runs on the same device, so the dashboard and TV remote are only reachable through it |
| `HOME_DOMAIN` | none | Name such as `myhome.local`. Signing in there also counts at names under it. |
| `TRUST_PROXY` | off | Set to `1` only behind your own reverse proxy, with port 3000 closed to everyone else |
| `SCAN_SUBNET`, `ROUTER_IP` | automatic | Finding devices on your Wi-Fi |

## How devices are recognised

Browsers never share a MAC address, so the server looks up the visitor's IP in the system's network table.
Where the system hides that table (Android without adb, or Docker Desktop), or the visitor isn't on the same
network, people are recognised by a device code kept in their browser.

- Blocking someone blocks their account, their MAC if known, and their device code.
- Neither is real security: a MAC can be faked, and clearing browser data gives a new device code.
  The password and your approval are what protect the dashboard.

To list devices, the server tries to connect to each address on your home network, at most every two minutes
and only while someone has the dashboard open. Devices that ignore this, such as some sleeping phones, can be missing.

## Start on boot (Linux)

Save as `/etc/systemd/system/home-dashboard.service`, then run `systemctl enable --now home-dashboard`.

```ini
[Unit]
Description=Home dashboard
After=network-online.target

[Service]
WorkingDirectory=/opt/home-dashboard
ExecStart=/usr/bin/node server/index.js
User=homedash
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## Change the code

- `server/` runs as it is. `npm run dev` restarts it when a file changes.
- `web/` holds the pages. After changing them, run `npm install` and `npm run build` on a computer and commit `dist/`.
  While working, run `npm run dev` and `npm run dev:web` together.
