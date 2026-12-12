import { t } from '../i18n.ts'

const icons: Record<string, string> = {
  alpine: "alpine.webp", armbian: "armbian.png", proxmox: "proxmox.ico", synology: "synology.ico",
  manjaro: "manjaro-.svg", suse: "openSUSE.svg", kali: "kail.svg",
};
export function osBadge(os: string | undefined, cls = "", decorative = false) {
  const name = os?.toLowerCase().replace("mac os", "macos").replace("red hat", "redhat") ?? "";
  const id = Object.keys(icons).find(k => name.includes(k)) ??
    name.match(/alibaba|alma|arch|centos|debian|fedora|gentoo|macos|mint|nix|opencloud|openwrt|oracle|redhat|rocky|ubuntu|windows/)?.[0] ?? "unknown";
  const img = new Image();
  img.className = ("os-badge " + cls).trim();
  img.alt = decorative ? "" : os || "";
  img.src = "/os-icons/os-" + (icons[id] || id + ".svg");
  img.onerror = () => { img.hidden = true; };
  return img;
}

const VIRT: Record<string, string> = {
  kvm: 'KVM',
  xen: 'Xen',
  vmware: 'VMware',
  'hyper-v': 'Hyper-V',
  virtualbox: 'VirtualBox',
  parallels: 'Parallels',
  apple: 'Apple Virtualization',
  vm: 'A virtual machine',
  openvz: 'OpenVZ container',
  lxc: 'LXC container',
  'lxc-libvirt': 'LXC container',
  docker: 'Docker container',
  podman: 'Podman container',
  'systemd-nspawn': 'nspawn container',
  wsl: 'WSL',
  none: 'No hypervisor seen',
}

// virtName is what a server runs in, in words ('' when its agent does not say).
export function virtName(v: string | undefined): string {
  if (!v) return ''
  return VIRT[v] ? t(VIRT[v]) : v.charAt(0).toUpperCase() + v.slice(1)
}
