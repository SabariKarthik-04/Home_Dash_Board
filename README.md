# Home dashboard

A Next.js dashboard for a home server: server health, connected devices, app links, daily tasks,
a shared calendar, notes and a home chat. It works on phones and desktops, in light and dark mode.

## Run it

Needs Node.js 22.13 or newer. It stores data in a local SQLite file unless you connect MySQL.

```sh
npm install
npm run build
npm start          # http://<server-ip>:3000
```

For development, use `npm run dev`.

**Register your own account first.** The first account becomes the admin. Everyone who registers
after that waits on the Users page until an admin approves them.

Always start it with `npm start`, not `next start`. `server.mjs` is what safely identifies visitors' devices.

## Run it on Android (Termux)

```sh
npm install
npm run build:termux
npm start
```

Use `npm start` rather than `npm run dev`: development mode is very slow on a phone. Android doesn't let
apps read some things, so CPU usage, temperature, visitors' MAC addresses and the device list may be missing.
Run `termux-wake-lock` to keep the server running while the screen is off.

## Run it with Docker

Compose starts the dashboard together with its own MySQL. You don't need Node.js or MySQL installed.

```sh
cp .env.example .env            # then set DB_PASSWORD, TZ and SERVER_IP
docker compose up -d --build
docker compose logs -f app      # shows "Database: MySQL, ..." when it is ready
```

- MySQL is only on an internal network shared with the dashboard. It has no open port.
- The first start creates the database with `DB_PASSWORD`. Changing it in `.env` later does not change it in MySQL.
- Data is in the `db-data` volume. `docker compose down` keeps it; **`docker compose down -v` deletes it.**
- Back up: `docker compose exec -T db sh -c 'MYSQL_PWD=$MYSQL_PASSWORD mysqldump --no-tablespaces -uhomedash home_dashboard' > backup.sql`
- On the Apps page use the server's network address. `localhost` would mean the container itself.
- To show more disks, mount a folder from each one in `compose.yaml` and list them in `.env`, for example
  `DISKS='Server=/disks/server,Media=/disks/media'`.
- **MAC detection needs Docker on Linux.** Docker Desktop on Windows and Mac hides visitors' addresses, so
  MACs show as "not detected" and the device list stays empty.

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
| `TRUST_PROXY` | off | Set to `1` only behind your own reverse proxy, with port 3000 closed to everyone else |

## How MAC detection works

Browsers never share a MAC address, so the server looks up the visitor's IP in its own ARP table.

- It works for devices on the same network as the server. Through a VPN, another subnet or the
  internet, the MAC shows as "not detected", and people can still register.
- Phones use a private MAC per Wi-Fi network, and some change it from time to time.
- A MAC can be faked. Treat it as a label; the password and admin approval are what protect the dashboard.

## Temperature

Linux usually reports it without setup. On Windows it often needs administrator rights, and
some machines have no readable sensor. The panel then says "No sensor available".

## Start on boot (Linux)

Save as `/etc/systemd/system/home-dashboard.service`, then run `systemctl enable --now home-dashboard`.

```ini
[Unit]
Description=Home dashboard
After=network-online.target

[Service]
WorkingDirectory=/opt/home-dashboard
ExecStart=/usr/bin/node server.mjs
User=homedash
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## Where things are

- `app/(home)/` – one folder per section
- `lib/actions/` – everything that changes data, with its permission checks
- `lib/db.ts`, `lib/schema.ts` – database connection and tables
- `lib/net.ts`, `lib/stats.ts` – device lookup and server readings
