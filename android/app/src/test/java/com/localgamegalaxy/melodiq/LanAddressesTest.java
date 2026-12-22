package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;

import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class LanAddressesTest {

    private final List<String> local = new ArrayList<>();
    private final List<String> other = new ArrayList<>();
    private final List<String> ipv6 = new ArrayList<>();

    private void add(String network, String address) throws Exception {
        LanAddresses.sort(network, InetAddress.getByName(address), local, other, ipv6);
    }

    @Test
    public void takesWifiHotspotAndCable() throws Exception {
        add("wlan0", "192.168.1.20");
        add("swlan0", "10.42.0.1");
        add("ap_br_wlan1", "192.168.43.1");
        add("eth0", "100.64.3.4"); // some networks use addresses that are not private
        assertEquals(Arrays.asList("192.168.1.20", "10.42.0.1", "192.168.43.1", "100.64.3.4"), local);
        assertEquals(Collections.emptyList(), other);
    }

    @Test
    public void leavesOutWhatNoGuestReaches() throws Exception {
        add("rmnet_data0", "10.20.30.40"); // mobile data
        add("tun0", "10.8.0.2"); // VPN
        add("v4-wlan0", "192.0.0.4"); // IPv4 emulation on an IPv6 network
        add("lo", "127.0.0.1");
        add("wlan0", "169.254.1.1");
        add("rmnet_data0", "2001:db8::2");
        add("wlan0", "fe80::1");
        assertEquals(Collections.emptyList(), local);
        assertEquals(Collections.emptyList(), other);
        assertEquals(Collections.emptyList(), ipv6);
    }

    @Test
    public void keepsIpv6ApartWithUniqueLocalAddressesFirst() throws Exception {
        add("wlan0", "2001:db8::1");
        add("wlan0", "fd00::1");
        assertEquals(Collections.emptyList(), local);
        assertEquals(Arrays.asList("fd00:0:0:0:0:0:0:1", "2001:db8:0:0:0:0:0:1"), ipv6);
    }

    @Test
    public void takesAnUnknownNetworkOnlyWithAPrivateAddress() throws Exception {
        add("vendor0", "192.168.7.1");
        add("vendor1", "93.184.216.34");
        assertEquals(Collections.emptyList(), local);
        assertEquals(Collections.singletonList("192.168.7.1"), other);
    }
}
