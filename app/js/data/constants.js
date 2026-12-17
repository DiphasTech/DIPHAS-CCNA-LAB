export const OFFICIAL_DOMAINS = [
  'Network Fundamentals',
  'Network Access',
  'IP Connectivity',
  'IP Services',
  'Security Fundamentals',
  'Automation and Programmability'
];

export const DOMAIN_WEIGHTS = {
  'Network Fundamentals': 15,
  'Network Access': 20,
  'IP Connectivity': 25,
  'IP Services': 10,
  'Security Fundamentals': 15,
  'Automation and Programmability': 15
};

export const DIFFICULTY_NOTES = {
  Beginner: 'Foundation terminology and first-pass recognition.',
  Easy: 'Straightforward recall and simple scenarios.',
  Intermediate: 'Multi-step reasoning or configuration interpretation.',
  Advanced: 'Complex scenarios, mixed technologies or detailed troubleshooting.',
  Expert: 'Highest-complexity items in the derived classification.'
};

export const DIFFICULTIES = ['Beginner', 'Easy', 'Intermediate', 'Advanced', 'Expert'];

export const FORMATS = [
  'single-answer-mcq',
  'multiple-answer-mcq',
  'drag-and-drop',
  'matching',
  'ordering',
  'fill-in-the-blank',
  'cli-interpretation',
  'configuration-output',
  'network-topology',
  'image-based',
  'simulation',
  'scenario-based'
];

export const VERIFICATION_STATUSES = ['VERIFIED', 'DISPUTED', 'UNVERIFIED', 'INCOMPLETE'];

export const LEARNING_PHASES = [
  { id: 'phase-01', name: 'Networking Foundations', objectives: ['OSI/TCP-IP models', 'LAN/WAN concepts', 'network devices'] },
  { id: 'phase-02', name: 'IPv4 Addressing and Subnetting', objectives: ['IPv4 addressing', 'subnetting', 'VLSM'] },
  { id: 'phase-03', name: 'IPv6', objectives: ['IPv6 addressing', 'link-local', 'prefixes'] },
  { id: 'phase-04', name: 'Switching and Network Access', objectives: ['VLANs', 'trunking', 'STP', 'EtherChannel'] },
  { id: 'phase-05', name: 'Routing and IP Connectivity', objectives: ['static routes', 'OSPF', 'FHRP'] },
  { id: 'phase-06', name: 'IP Services', objectives: ['NAT', 'DHCP', 'DNS', 'NTP', 'SNMP', 'QoS'] },
  { id: 'phase-07', name: 'Network Security', objectives: ['ACLs', 'port security', 'AAA', 'VPN'] },
  { id: 'phase-08', name: 'Wireless Networking', objectives: ['WLANs', 'WPA', 'WLC', 'CAPWAP'] },
  { id: 'phase-09', name: 'Automation and Programmability', objectives: ['SDN', 'APIs', 'Ansible', 'JSON'] },
  { id: 'phase-10', name: 'Practical Troubleshooting', objectives: ['CLI output', 'connectivity', 'configuration faults'] },
  { id: 'phase-11', name: 'Examination Preparation', objectives: ['mixed review', 'mock examinations', 'timed practice'] },
  { id: 'phase-12', name: 'Final Readiness', objectives: ['weak-area revision', 'full-bank exams', 'final verification'] }
];

export const PHASE_KEYWORDS = {
  'phase-01': /network fundamentals|osi|tcp\/ip|collision domain|broadcast domain|device role|topology/i,
  'phase-02': /ipv4|subnet|subnetting|wildcard|vlsm|private address/i,
  'phase-03': /ipv6|link-local|eui-64|ipv6 address/i,
  'phase-04': /vlan|trunk|802\.1q|stp|spanning|etherchannel|lacp|switch|port security/i,
  'phase-05': /ospf|static route|default route|routing table|next hop|administrative distance|hsrp|fhrp|intervlan/i,
  'phase-06': /nat|pat|dhcp|dns|ntp|snmp|syslog|qos|ftp|tftp|ssh|ip helper/i,
  'phase-07': /acl|access control list|aaa|radius|vpn|ipsec|802\.1x|dhcp snooping|arp inspection|security/i,
  'phase-08': /wlan|wireless|ssid|wpa|wlc|capwap|802\.11|access point/i,
  'phase-09': /sdn|controller|ansible|puppet|chef|rest api|json|yaml|automation|programmability|dna|python|ai|machine learning/i,
  'phase-10': /troubleshoot|show |debug|failed|cannot|unable|verify|problem|issue|output/i,
  'phase-11': /exam|mock|review|practice|choose two|choose three/i,
  'phase-12': /mastery|readiness|final|verified|confidence/i
};

export const LEVELS = [
  { name: 'Networking Newcomer', minXp: 0 },
  { name: 'Packet Explorer', minXp: 100 },
  { name: 'Switching Apprentice', minXp: 300 },
  { name: 'Routing Practitioner', minXp: 700 },
  { name: 'Network Specialist', minXp: 1400 },
  { name: 'CCNA Challenger', minXp: 2600 },
  { name: 'Network Master', minXp: 4500 }
];
