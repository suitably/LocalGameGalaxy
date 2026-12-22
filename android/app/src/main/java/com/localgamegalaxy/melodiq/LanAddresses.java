package com.localgamegalaxy.melodiq;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The addresses under which guests in the same network reach this device: Wi-Fi, its own
 * hotspot, cable, USB and Bluetooth tethering. A phone usually also has mobile data and maybe a
 * VPN; those addresses often look private too but no guest can reach them.
 * IPv6 counts only in a network without IPv4: Android does not tell an app which of its IPv6
 * addresses are temporary, and every address makes the QR code larger.
 */
final class LanAddresses {

    /** Names are the manufacturer's choice; unknown ones count only with a private address. */
    private static final Pattern LOCAL = Pattern.compile("(wlan|swlan|ap|softap|eth|br|p2p|rndis|usb|ncm|bt-pan)[\\w-]*");

    private static final Pattern UNREACHABLE = Pattern.compile("(rmnet|r_rmnet|ccmni|pdp|wwan|seth|v4-|clat|tun|tap|ppp|ipsec|wg|dummy|lo)[\\w-]*");

    private LanAddresses() {}

    static List<String> current() {
        List<String> local = new ArrayList<>();
        List<String> other = new ArrayList<>();
        List<String> ipv6 = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces == null) return local;
            for (NetworkInterface network : Collections.list(interfaces)) {
                if (!network.isUp() || network.isLoopback()) continue;
                for (InetAddress address : Collections.list(network.getInetAddresses())) {
                    sort(network.getName(), address, local, other, ipv6);
                }
            }
        } catch (SocketException e) {
            // offline
        }
        local.addAll(other);
        return local.isEmpty() ? ipv6 : local;
    }

    /** Puts an address into the list it belongs to, or into none. */
    static void sort(
        String network,
        InetAddress address,
        List<String> local,
        List<String> other,
        List<String> ipv6
    ) {
        if (address.isLoopbackAddress() || address.isLinkLocalAddress()) return;
        if (UNREACHABLE.matcher(network).matches()) return;
        boolean isLocal = LOCAL.matcher(network).matches();
        if (address instanceof Inet6Address) {
            if (!isLocal) return;
            boolean uniqueLocal = (address.getAddress()[0] & 0xfe) == 0xfc;
            ipv6.add(uniqueLocal ? 0 : ipv6.size(), address.getHostAddress());
        } else if (isLocal) {
            local.add(address.getHostAddress());
        } else if (address.isSiteLocalAddress()) {
            other.add(address.getHostAddress());
        }
    }
}
