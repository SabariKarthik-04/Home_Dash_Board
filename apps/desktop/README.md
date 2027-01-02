# Windows app

Finds the home server on the network and shows the dashboard in its own window. For 64-bit Windows 10 and 11.

## Use

Download it from the dashboard's **Get the app** page and open it. There is nothing to install: keep the file where you
like and pin it to the taskbar. It finds the server in the same way as the
[Android app](../android/README.md#how-it-finds-the-server), and only connects by itself to the server you picked.

To switch servers, right-click the title bar and choose **Change server…**.

Sign-in and settings are in `%LOCALAPPDATA%\HomeDashboard`. To remove the app, delete that folder and the file.

## Build

```sh
node apps/desktop/build.mjs
```

It needs Node and Windows, not Visual Studio. It uses the C# compiler in Windows and Microsoft's WebView2 library, whose
licence is inside the finished file.
