package main

import (
	"errors"
	"net"

	"github.com/pion/ice/v4"
)

// familyMux is one UDP port in two address families: an IPv4 socket and, where
// the machine has IPv6, an IPv6 one. ice.MultiUDPMuxDefault does not fit: it
// remembers the interface addresses of the moment it was created, and the
// listener outlives a change of network (hotspot switched on, new Wi-Fi).
type familyMux struct {
	v4, v6 *ice.UDPMuxDefault // v6 is nil without IPv6
}

func isIPv4(addr net.Addr) bool {
	udp, ok := addr.(*net.UDPAddr)
	return ok && udp.IP.To4() != nil
}

func (m *familyMux) GetConn(ufrag string, addr net.Addr) (net.PacketConn, error) {
	if isIPv4(addr) {
		return m.v4.GetConn(ufrag, addr)
	}
	if m.v6 == nil {
		return nil, errors.New("no IPv6 socket")
	}
	return m.v6.GetConn(ufrag, addr)
}

func (m *familyMux) RemoveConnByUfrag(ufrag string) {
	m.v4.RemoveConnByUfrag(ufrag)
	if m.v6 != nil {
		m.v6.RemoveConnByUfrag(ufrag)
	}
}

// GetListenAddresses returns this device's current addresses. The IPv6 mux
// lists the IPv4 ones too, which its socket cannot serve, and leaves out ::1,
// which pion never collects; without it a guest on this device could not
// connect over loopback.
func (m *familyMux) GetListenAddresses() []net.Addr {
	addrs := m.v4.GetListenAddresses()
	if m.v6 == nil {
		return addrs
	}
	for _, addr := range m.v6.GetListenAddresses() {
		if !isIPv4(addr) {
			addrs = append(addrs, addr)
		}
	}
	port := m.v6.LocalAddr().(*net.UDPAddr).Port
	return append(addrs, &net.UDPAddr{IP: net.IPv6loopback, Port: port})
}

func (m *familyMux) Close() error {
	err := m.v4.Close()
	if m.v6 != nil {
		err = errors.Join(err, m.v6.Close())
	}
	return err
}
