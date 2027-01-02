using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

/// Finds the dashboard on the home network, in the same way as the phone app (apps/android/src/java/home/dashboard/Finder.java).
static class Finder
{
    public const string Name = "myhome.local";
    /// nginx first, then the dashboard's own port.
    static readonly int[] Ports = { 8080, 3000 };

    /// Whether a dashboard answers at an address such as http://myhome.local:8080.
    public static bool IsDashboard(string server)
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create(server + "/api/session");
            request.Proxy = null; // a work proxy can't reach the home network
            request.Timeout = request.ReadWriteTimeout = 4000;
            request.AllowAutoRedirect = false;
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var body = response.GetResponseStream())
            {
                var start = new byte[8];
                int n = 0, got;
                while (n < start.Length && (got = body.Read(start, n, start.Length - n)) > 0) n += got;
                return response.StatusCode == HttpStatusCode.OK && Encoding.UTF8.GetString(start, 0, n) == "{\"user\":";
            }
        }
        catch (Exception) { return false; }
    }

    /// What someone typed, as the addresses it could mean.
    public static List<string> Addresses(string typed)
    {
        var list = new List<string>();
        var s = typed.Trim();
        if (!s.Contains("://")) s = "http://" + s;
        Uri u;
        if (!Uri.TryCreate(s, UriKind.Absolute, out u) || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "") return list;
        var site = u.Scheme + "://" + u.Host;
        var end = s.Substring(s.IndexOf("://") + 3).Split('/')[0];
        if (System.Text.RegularExpressions.Regex.IsMatch(end, @":\d+$")) list.Add(site + ":" + u.Port);
        else
        {
            if (u.Scheme == "http") list.AddRange(Ports.Select(p => site + ":" + p));
            list.Add(site);
        }
        return list;
    }

    static string ByHost(string host)
    {
        return Ports.Select(p => "http://" + host + ":" + p).FirstOrDefault(IsDashboard);
    }

    /// The dashboard with the home's name. Without one, or when everything is asked for, every dashboard on the network.
    public static async Task<List<string>> Find(bool everything)
    {
        var named = Task.Run(() => { try { Dns.GetHostAddresses(Name); } catch (SocketException) { return null; } return ByHost(Name); }); // the first look-up can be slow
        var asked = Task.Run(() => LookUp(Name));
        var found = new List<string>();
        // The name is better to remember than a number, which can change, but Windows can need 7 seconds to look it up the first time.
        var ip = await asked;
        string name = null;
        if (ip == null || await Task.WhenAny(named, Task.Delay(9000)) == named) name = await named;
        if (name == null && ip != null) name = await Task.Run(() => ByHost(ip));
        if (name != null) found.Add(name);
        if (name != null && !everything) return found;
        // Only now every address, as this many connections would slow the look-ups above.
        var slots = new SemaphoreSlim(128);
        var tries = Networks().SelectMany(prefix => Enumerable.Range(1, 254).Select(i => prefix + i)).Select(host => Try(host, slots)).ToList();
        foreach (var server in await Task.WhenAll(tries))
            if (server != null && !found.Contains(server) && (ip == null || !server.StartsWith("http://" + ip + ":"))) found.Add(server); // not the same one twice
        return found;
    }

    static async Task<string> Try(string host, SemaphoreSlim slots)
    {
        await slots.WaitAsync().ConfigureAwait(false);
        try
        {
            foreach (var port in Ports)
                if (await Opens(host, port).ConfigureAwait(false)) return await Task.Run(() => ByHost(host)).ConfigureAwait(false);
            return null;
        }
        finally { slots.Release(); }
    }
    static async Task<bool> Opens(string host, int port)
    {
        using (var socket = new TcpClient())
        {
            var connecting = socket.ConnectAsync(host, port);
            var ignored = connecting.ContinueWith(t => t.Exception, TaskContinuationOptions.OnlyOnFaulted);
            return await Task.WhenAny(connecting, Task.Delay(700)).ConfigureAwait(false) == connecting && connecting.Status == TaskStatus.RanToCompletion;
        }
    }

    /// The home networks this computer is on, such as "192.168.1.". Ones without a router are left out, as those are usually virtual.
    public static List<string> Networks()
    {
        try
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback && n.NetworkInterfaceType != NetworkInterfaceType.Tunnel && n.NetworkInterfaceType != NetworkInterfaceType.Ppp)
                .Select(n => n.GetIPProperties())
                .Where(p => p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
                .SelectMany(p => p.UnicastAddresses).Select(a => a.Address).Where(IsHome)
                .Select(a => a.ToString()).Select(a => a.Substring(0, a.LastIndexOf('.') + 1)).Distinct().ToList();
        }
        catch (NetworkInformationException) { return new List<string>(); }
    }
    static bool IsHome(IPAddress a)
    {
        var b = a.GetAddressBytes();
        return b.Length == 4 && (b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] < 32) || (b[0] == 192 && b[1] == 168));
    }

    /* ---------- Names ending in .local ---------- */

    /// Asks the network who has a name.
    public static string LookUp(string name)
    {
        var ask = new List<byte> { 0x48, 0x44, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0 };
        foreach (var part in name.Split('.')) { var b = Encoding.UTF8.GetBytes(part); ask.Add((byte)b.Length); ask.AddRange(b); }
        ask.AddRange(new byte[] { 0, 0, 1, 0, 1 });
        for (var i = 0; i < 3; i++)
            try
            {
                using (var socket = new UdpClient(AddressFamily.InterNetwork))
                {
                    socket.Client.ReceiveTimeout = 700;
                    socket.Send(ask.ToArray(), ask.Count, new IPEndPoint(IPAddress.Parse("224.0.0.251"), 5353));
                    var from = new IPEndPoint(IPAddress.Any, 0);
                    var ip = Address(socket.Receive(ref from));
                    if (ip != null) return ip;
                }
            }
            catch (SocketException) { /* no answer */ }
        return null;
    }

    /// The first IPv4 address in an answer.
    public static string Address(byte[] m)
    {
        try
        {
            if (m.Length < 12 || (m[2] & 0x80) == 0) return null;
            var at = 12;
            for (var n = U16(m, 4); n > 0; n--) at = AfterName(m, at) + 4;
            for (var n = U16(m, 6); n > 0; n--)
            {
                at = AfterName(m, at);
                int type = U16(m, at), size = U16(m, at + 8);
                at += 10;
                if (type == 1 && size == 4) return m[at] + "." + m[at + 1] + "." + m[at + 2] + "." + m[at + 3];
                at += size;
            }
        }
        catch (IndexOutOfRangeException) { /* damaged answer */ }
        return null;
    }
    static int U16(byte[] m, int at) { return m[at] << 8 | m[at + 1]; }
    static int AfterName(byte[] m, int at)
    {
        while (m[at] != 0)
        {
            if ((m[at] & 0xc0) == 0xc0) return at + 2;
            at += m[at] + 1;
        }
        return at + 1;
    }
}
