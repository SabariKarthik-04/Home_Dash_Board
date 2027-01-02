# Android app

Finds the home server on the Wi-Fi and shows the dashboard full screen. Needs Android 7 or newer.

## Install

1. On the phone, open the dashboard in a browser and tap **Get the app**.
2. Open the downloaded file and allow installing from that source when Android asks.
3. Open **Home**, tap your server and sign in. Next time it opens by itself.

To switch servers, hold the app's icon and tap **Change server**.

## How it finds the server

1. It asks for `myhome.local` on port 8080, then 3000. This works on phones that can't open `.local` names themselves.
2. If nothing answers, it tries those two ports on every address of the Wi-Fi, which takes several seconds.
3. You can always type an address instead.

It only connects by itself to the server you picked. At any new address it asks first, because on someone else's Wi-Fi
another server could pretend to be yours. To change the name or ports, edit `NAME` and `PORTS` in
`src/java/home/dashboard/Finder.java`.

## Build

Needs Node and a JDK (17 or newer). Android Studio isn't needed.

```sh
node apps/android/build.mjs
```

The first build makes a signing key in `apps/android/signing`, which git ignores. **Back that folder up and keep it
private.** Android only installs an update over the old app if it's signed with the same key. Raise
`android:versionCode` in `src/AndroidManifest.xml` for each new version.
