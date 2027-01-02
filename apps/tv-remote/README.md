# TV remote

Finds Android TVs and TV boxes on your Wi-Fi (Google TV, Airtel Xstream and similar), pairs with the code they
show on screen, and turns your phone into a remote. It needs no app on the TV, no adb and no packages to install.

## Use it

1. From the main folder run `npm run start:all`, which starts the dashboard and this app together.
   (To run only this app: `npm run start:tv`.)
2. In the dashboard, open **Apps > Add app**. Name: `TV remote`. Address: `http://<server-ip>:3001`,
   using the **same address you open the dashboard with**. Tick **Open inside the dashboard**.
3. Open it, tap **Pair** next to your TV and type the code from the TV screen.

## Who can use it

It uses the dashboard's sign-in, so only whitelisted people can control the TV. Only admins can add or remove TVs.
The sign-in is shared through the address, so opening one as `localhost` and the other by IP won't work.

`data/tv.json` holds the key your TVs trust. Keep it private.

## Settings (in the dashboard's `.env`)

| Name | Default | Use |
| --- | --- | --- |
| `TV_PORT` | `3001` | Port for this app |
| `DASHBOARD_URL` | `http://127.0.0.1:<PORT>` | Where the dashboard runs, seen from this app |
| `SCAN_SUBNET`, `ROUTER_IP` | automatic | Shared with the dashboard |

To remove the pairing from the TV's side as well, clear the data of "Android TV Remote Service" in the TV's app settings.
