package home.dashboard;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** Finds the dashboard on the home network: first by name, then by trying every address. Blocks, so never call it from the screen's thread. */
final class Finder {
    static final String NAME = "myhome.local";
    /** nginx first, then the dashboard's own port. */
    static final int[] PORTS = {8080, 3000};

    private Finder() {}

    /** Whether a dashboard answers at an address such as http://myhome.local:8080. */
    static boolean isDashboard(String base) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(base + "/api/session").openConnection();
            c.setConnectTimeout(3000);
            c.setReadTimeout(4000);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return false;
            byte[] start = new byte[8];
            int n = 0;
            try (InputStream in = c.getInputStream()) {
                for (int got; n < start.length && (got = in.read(start, n, start.length - n)) > 0; ) n += got;
            }
            return new String(start, 0, n, StandardCharsets.UTF_8).equals("{\"user\":");
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** What someone typed, as the addresses it could mean. */
    static List<String> addresses(String typed) {
        String s = typed.trim();
        if (!s.matches("(?i)https?://.*")) s = "http://" + s;
        List<String> list = new ArrayList<>();
        try {
            URI u = new URI(s);
            if (u.getHost() == null) return list;
            String base = u.getScheme().toLowerCase() + "://" + u.getHost().toLowerCase();
            if (u.getPort() != -1) list.add(base + ":" + u.getPort());
            else {
                if (base.startsWith("http:")) for (int p : PORTS) list.add(base + ":" + p);
                list.add(base);
            }
        } catch (Exception e) { /* not an address */ }
        return list;
    }

    static String firstDashboard(List<String> addresses) {
        for (String a : addresses) if (isDashboard(a)) return a;
        return null;
    }

    private static String byHost(String host) {
        for (int p : PORTS) if (isDashboard("http://" + host + ":" + p)) return "http://" + host + ":" + p;
        return null;
    }

    /**
     * The dashboard with the home's name. Without one, or when everything is asked for, every dashboard on the network.
     */
    static List<String> find(boolean everything) {
        ExecutorService pool = Executors.newFixedThreadPool(64);
        try {
            // Phones differ: some look up .local names themselves, others need to be helped.
            Future<String> named = pool.submit(() -> byHost(NAME));
            Future<String> asked = pool.submit(() -> lookUp(NAME));
            Set<String> found = new LinkedHashSet<>();
            // The name is better to remember than a number, which can change, but some phones take long to give up on it.
            String ip = get(asked), name = null;
            try { name = ip == null ? named.get() : named.get(9000, TimeUnit.MILLISECONDS); } catch (Exception e) { /* use the number */ }
            if (name == null && ip != null) name = byHost(ip);
            if (name != null) found.add(name);
            if (name != null && !everything) return new ArrayList<>(found);
            // Only now every address, as this many connections would slow the look-ups above.
            List<Future<String>> tries = new ArrayList<>();
            for (String prefix : networks())
                for (int i = 1; i < 255; i++) {
                    String host = prefix + i;
                    tries.add(pool.submit((Callable<String>) () -> opens(host) ? byHost(host) : null));
                }
            for (Future<String> t : tries) {
                String a = get(t);
                if (a != null && (ip == null || !a.startsWith("http://" + ip + ":"))) found.add(a); // not the same one twice
            }
            return new ArrayList<>(found);
        } finally {
            pool.shutdownNow();
        }
    }

    private static String get(Future<String> f) {
        try { return f.get(); } catch (Exception e) { return null; }
    }

    private static boolean opens(String host) {
        for (int p : PORTS)
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress(host, p), 700);
                return true;
            } catch (IOException e) { /* nothing there */ }
        return false;
    }

    /** The home networks this phone is on, such as "192.168.1.". Mobile data and VPNs are left alone. */
    static Set<String> networks() {
        Set<String> list = new TreeSet<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint() || n.getName().matches("(rmnet|ccmni|pdp|tun|ppp|clat|v4-).*")) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses()))
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) list.add(a.getHostAddress().replaceAll("\\d+$", ""));
            }
        } catch (IOException | RuntimeException e) { /* searching by name can still work */ }
        return list;
    }

    /* ---------- Names ending in .local ---------- */

    /** Asks the network who has a name. Works on phones that can't do that themselves. */
    static String lookUp(String name) {
        ByteArrayOutputStream q = new ByteArrayOutputStream();
        q.write(new byte[] {0x48, 0x44, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0}, 0, 12);
        for (String part : name.split("\\.")) {
            byte[] b = part.getBytes(StandardCharsets.UTF_8);
            q.write(b.length);
            q.write(b, 0, b.length);
        }
        q.write(new byte[] {0, 0, 1, 0, 1}, 0, 5);
        byte[] ask = q.toByteArray();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setSoTimeout(700);
            InetAddress group = InetAddress.getByName("224.0.0.251");
            for (int i = 0; i < 3; i++) {
                s.send(new DatagramPacket(ask, ask.length, group, 5353));
                DatagramPacket in = new DatagramPacket(new byte[1500], 1500);
                try {
                    s.receive(in);
                } catch (IOException e) {
                    continue;
                }
                String ip = address(in.getData(), in.getLength());
                if (ip != null) return ip;
            }
        } catch (IOException e) { /* no Wi-Fi */ }
        return null;
    }

    /** The first IPv4 address in an answer. */
    static String address(byte[] m, int length) {
        try {
            if (length < 12 || (m[2] & 0x80) == 0) return null;
            int at = 12;
            for (int n = u16(m, 4); n > 0; n--) at = afterName(m, at) + 4;
            for (int n = u16(m, 6); n > 0; n--) {
                at = afterName(m, at);
                int type = u16(m, at), size = u16(m, at + 8);
                at += 10;
                if (type == 1 && size == 4 && at + 4 <= length)
                    return (m[at] & 255) + "." + (m[at + 1] & 255) + "." + (m[at + 2] & 255) + "." + (m[at + 3] & 255);
                at += size;
            }
        } catch (ArrayIndexOutOfBoundsException e) { /* damaged answer */ }
        return null;
    }
    private static int u16(byte[] m, int at) { return (m[at] & 255) << 8 | (m[at + 1] & 255); }
    private static int afterName(byte[] m, int at) {
        while (m[at] != 0) {
            if ((m[at] & 0xc0) == 0xc0) return at + 2;
            at += m[at] + 1;
        }
        return at + 1;
    }
}
