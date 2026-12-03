import type { SkillCategory, SkillDifficulty } from "@/lib/domain/enums";

export type LearningResource = { title: string; url: string };

export type SkillDefinition = {
  slug: string;
  name: string;
  category: SkillCategory;
  /** Phrases that count as this skill when found in a listing or a resume (matched case-insensitively). */
  aliases: string[];
  difficulty: SkillDifficulty;
  resources: LearningResource[];
};

// Reusable, free learning resources from established providers.
const R = {
  msLearn: { title: "Microsoft Learn training", url: "https://learn.microsoft.com/training/" },
  messerA: { title: "Professor Messer: CompTIA A+ course", url: "https://www.professormesser.com/free-a-plus-training/" },
  messerNet: { title: "Professor Messer: Network+ course", url: "https://www.professormesser.com/network-plus/" },
  messerSec: { title: "Professor Messer: Security+ course", url: "https://www.professormesser.com/security-plus/" },
  netacad: { title: "Cisco Networking Academy", url: "https://www.netacad.com/" },
  tryhackme: { title: "TryHackMe guided labs", url: "https://tryhackme.com/" },
  nistCsf: { title: "NIST Cybersecurity Framework", url: "https://www.nist.gov/cyberframework" },
  nistRmf: { title: "NIST Risk Management Framework", url: "https://csrc.nist.gov/projects/risk-management" },
  owasp: { title: "OWASP Top Ten", url: "https://owasp.org/www-project-top-ten/" },
  aws: { title: "AWS Skill Builder", url: "https://skillbuilder.aws/" },
  gcp: { title: "Google Cloud Skills Boost", url: "https://www.cloudskillsboost.google/" },
  fcc: { title: "freeCodeCamp", url: "https://www.freecodecamp.org/learn" },
  python: { title: "The Python Tutorial", url: "https://docs.python.org/3/tutorial/" },
  linuxJourney: { title: "Linux Journey", url: "https://linuxjourney.com/" },
  bandit: { title: "OverTheWire: Bandit", url: "https://overthewire.org/wargames/bandit/" },
  proGit: { title: "Pro Git (free book)", url: "https://git-scm.com/book" },
  powershell: { title: "PowerShell documentation", url: "https://learn.microsoft.com/powershell/" },
  splunk: { title: "Splunk training", url: "https://www.splunk.com/en_us/training.html" },
  wireshark: { title: "Wireshark documentation", url: "https://www.wireshark.org/docs/" },
  cisa: { title: "CISA cybersecurity training", url: "https://www.cisa.gov/resources-tools/training" },
  mitre: { title: "MITRE ATT&CK", url: "https://attack.mitre.org/" },
  googleIt: { title: "Google IT Support Certificate", url: "https://grow.google/certificates/it-support/" },
  googleCyber: { title: "Google Cybersecurity Certificate", url: "https://grow.google/certificates/cybersecurity/" },
  docker: { title: "Docker: Get started", url: "https://docs.docker.com/get-started/" },
  terraform: { title: "HashiCorp Terraform tutorials", url: "https://developer.hashicorp.com/terraform/tutorials" },
  mdn: { title: "MDN Web Docs", url: "https://developer.mozilla.org/docs/Learn" },
  cs50: { title: "Harvard CS50", url: "https://cs50.harvard.edu/x/" },
  axelos: { title: "ITIL overview (PeopleCert)", url: "https://www.peoplecert.org/browse-certifications/it-governance-and-service-management/ITIL-1" },
} satisfies Record<string, LearningResource>;

function skill(
  slug: string,
  name: string,
  category: SkillCategory,
  difficulty: SkillDifficulty,
  aliases: string[],
  resources: LearningResource[],
): SkillDefinition {
  return { slug, name, category, difficulty, aliases, resources };
}

export const SKILL_TAXONOMY: readonly SkillDefinition[] = [
  // ---------- Help Desk & IT Support ----------
  skill("troubleshooting", "Hardware & software troubleshooting", "help_desk_it_support", "beginner", ["troubleshooting", "troubleshoot", "technical troubleshooting", "break/fix", "diagnose technical"], [R.messerA, R.googleIt]),
  skill("ticketing-systems", "Ticketing systems", "help_desk_it_support", "beginner", ["ticketing system", "ticketing systems", "ticketing software", "servicenow", "jira service management", "zendesk", "freshservice", "freshdesk", "service desk tickets", "help desk tickets"], [R.googleIt]),
  skill("active-directory", "Active Directory & Entra ID", "help_desk_it_support", "intermediate", ["active directory", "entra id", "azure ad", "azure active directory", "ad ds"], [R.msLearn]),
  skill("microsoft-365", "Microsoft 365 administration", "help_desk_it_support", "beginner", ["microsoft 365", "office 365", "o365", "m365", "exchange online", "microsoft office"], [R.msLearn]),
  skill("google-workspace", "Google Workspace administration", "help_desk_it_support", "beginner", ["google workspace", "g suite", "gsuite"], [R.googleIt]),
  skill("remote-support", "Remote support tools", "help_desk_it_support", "beginner", ["remote desktop", "remote support", "rdp", "teamviewer", "anydesk", "remote assistance"], [R.messerA]),
  skill("hardware-support", "PC hardware, imaging & peripherals", "help_desk_it_support", "beginner", ["desktop support", "hardware support", "pc hardware", "computer hardware", "imaging", "laptop deployment", "printers", "peripherals", "hardware repair"], [R.messerA]),
  skill("mobile-device-management", "Mobile device management", "help_desk_it_support", "intermediate", ["mobile device management", "mdm", "intune", "jamf", "endpoint management"], [R.msLearn]),
  skill("itil", "ITIL / IT service management", "help_desk_it_support", "intermediate", ["itil", "itsm", "it service management"], [R.axelos]),
  skill("technical-documentation", "Technical documentation", "help_desk_it_support", "beginner", ["technical documentation", "knowledge base", "knowledge articles", "documenting", "standard operating procedures", "sops"], [R.googleIt]),
  skill("comptia-a-plus", "CompTIA A+", "help_desk_it_support", "beginner", ["comptia a+", "a+ certification", "a+ certified", "a+ cert"], [R.messerA]),

  // ---------- Networking ----------
  skill("tcp-ip", "TCP/IP & networking fundamentals", "networking", "beginner", ["tcp/ip", "tcp ip", "osi model", "networking fundamentals", "network fundamentals", "networking concepts", "network protocols", "networking basics", "basic networking"], [R.messerNet, R.netacad]),
  skill("dns-dhcp", "DNS & DHCP", "networking", "beginner", ["dns", "dhcp"], [R.messerNet]),
  skill("routing-switching", "Routing & switching", "networking", "intermediate", ["routing and switching", "routing & switching", "routers", "switches", "vlan", "vlans", "cisco ios", "ospf", "bgp"], [R.netacad]),
  skill("vpn", "VPN", "networking", "beginner", ["vpn", "virtual private network"], [R.messerNet]),
  skill("firewalls", "Firewalls", "networking", "intermediate", ["firewall", "firewalls", "palo alto", "fortinet", "fortigate"], [R.messerSec, R.netacad]),
  skill("wireless-networking", "Wireless networking", "networking", "beginner", ["wireless networking", "wireless networks", "wi-fi", "wifi", "wlan"], [R.messerNet]),
  skill("wireshark", "Packet analysis (Wireshark)", "networking", "intermediate", ["wireshark", "packet analysis", "packet capture", "tcpdump"], [R.wireshark]),
  skill("network-monitoring", "Network monitoring", "networking", "intermediate", ["network monitoring", "solarwinds", "nagios", "zabbix", "prtg"], [R.netacad]),
  skill("comptia-network-plus", "CompTIA Network+", "networking", "intermediate", ["network+", "comptia network+"], [R.messerNet]),
  skill("ccna", "Cisco CCNA", "networking", "advanced", ["ccna", "cisco certified network associate"], [R.netacad]),

  // ---------- Cybersecurity ----------
  skill("security-fundamentals", "Security fundamentals", "cybersecurity", "beginner", ["information security", "cybersecurity fundamentals", "security fundamentals", "security principles", "security concepts", "cia triad", "cybersecurity principles", "cyber security"], [R.messerSec, R.googleCyber]),
  skill("siem", "SIEM & log analysis", "cybersecurity", "intermediate", ["siem", "splunk", "qradar", "microsoft sentinel", "log analysis", "security monitoring", "elastic security"], [R.splunk, R.tryhackme]),
  skill("incident-response", "Incident response", "cybersecurity", "intermediate", ["incident response", "incident handling", "security incidents"], [R.cisa, R.tryhackme]),
  skill("vulnerability-management", "Vulnerability management", "cybersecurity", "intermediate", ["vulnerability management", "vulnerability scanning", "vulnerability assessment", "vulnerability assessments", "nessus", "qualys", "tenable"], [R.tryhackme, R.cisa]),
  skill("iam", "Identity & access management", "cybersecurity", "intermediate", ["identity and access management", "identity & access management", "iam", "access management", "single sign-on", "sso", "multi-factor authentication", "mfa", "okta", "access control", "access reviews"], [R.msLearn]),
  skill("endpoint-security", "Endpoint security (EDR)", "cybersecurity", "intermediate", ["endpoint security", "endpoint protection", "edr", "antivirus", "crowdstrike", "defender for endpoint", "sentinelone"], [R.msLearn]),
  skill("threat-intelligence", "Threat intelligence & MITRE ATT&CK", "cybersecurity", "advanced", ["threat intelligence", "threat hunting", "mitre att&ck", "mitre attack", "threat analysis"], [R.mitre]),
  skill("penetration-testing", "Penetration testing basics", "cybersecurity", "advanced", ["penetration testing", "pentest", "pentesting", "ethical hacking", "kali linux", "burp suite", "metasploit"], [R.tryhackme]),
  skill("application-security", "Web application security (OWASP)", "cybersecurity", "intermediate", ["owasp", "web application security", "application security", "appsec", "secure coding"], [R.owasp]),
  skill("email-security", "Phishing analysis & email security", "cybersecurity", "beginner", ["phishing", "email security", "security awareness"], [R.cisa]),
  skill("cryptography", "Encryption & PKI", "cybersecurity", "intermediate", ["encryption", "cryptography", "pki", "tls", "certificates management"], [R.messerSec]),
  skill("comptia-security-plus", "CompTIA Security+", "cybersecurity", "intermediate", ["security+", "comptia security+", "sec+"], [R.messerSec]),

  // ---------- Operating Systems ----------
  skill("windows", "Windows desktop administration", "operating_systems", "beginner", ["windows 10", "windows 11", "windows os", "microsoft windows", "windows operating system", "windows operating systems", "windows administration", "windows"], [R.msLearn, R.messerA]),
  skill("windows-server", "Windows Server & Group Policy", "operating_systems", "intermediate", ["windows server", "group policy", "gpo"], [R.msLearn]),
  skill("linux", "Linux administration", "operating_systems", "intermediate", ["linux", "ubuntu", "red hat", "rhel", "centos", "debian", "unix"], [R.linuxJourney, R.bandit]),
  skill("macos", "macOS support", "operating_systems", "beginner", ["macos", "mac os", "mac os x", "apple devices", "apple hardware"], [R.messerA]),
  skill("virtualization", "Virtualization", "operating_systems", "intermediate", ["virtualization", "vmware", "hyper-v", "virtual machines", "virtualbox", "vsphere"], [R.msLearn]),
  skill("ios-android", "iOS & Android device support", "operating_systems", "beginner", ["iphone", "ipad", "ios devices", "android", "mobile devices"], [R.messerA]),

  // ---------- Programming ----------
  skill("python", "Python", "programming", "beginner", ["python"], [R.python, R.fcc]),
  skill("powershell", "PowerShell", "programming", "intermediate", ["powershell"], [R.powershell]),
  skill("bash", "Bash & shell scripting", "programming", "intermediate", ["bash", "shell scripting", "shell scripts", "shell script"], [R.bandit, R.linuxJourney]),
  skill("sql", "SQL & relational databases", "programming", "beginner", ["sql", "mysql", "postgresql", "postgres", "sql server", "relational databases", "relational database"], [R.fcc]),
  skill("javascript", "JavaScript / TypeScript", "programming", "intermediate", ["javascript", "typescript", "node.js", "nodejs", "react"], [R.mdn, R.fcc]),
  skill("java", "Java", "programming", "intermediate", ["java"], [R.cs50]),
  skill("c-cpp", "C / C++", "programming", "advanced", ["c++", "c/c++"], [R.cs50]),
  skill("csharp", "C# / .NET", "programming", "intermediate", ["c#", ".net"], [R.msLearn]),
  skill("html-css", "HTML & CSS", "programming", "beginner", ["html", "css"], [R.mdn]),
  skill("git", "Git & version control", "programming", "beginner", ["git", "github", "gitlab", "version control"], [R.proGit]),
  skill("scripting-automation", "Scripting & automation", "programming", "intermediate", ["scripting", "automation", "automate tasks", "scripting languages", "scripting language"], [R.python, R.powershell]),
  skill("data-structures", "Data structures & algorithms", "programming", "advanced", ["data structures", "algorithms"], [R.cs50]),
  skill("apis", "REST APIs", "programming", "intermediate", ["rest api", "rest apis", "restful", "apis"], [R.mdn]),

  // ---------- Cloud Computing ----------
  skill("cloud-fundamentals", "Cloud fundamentals", "cloud_computing", "beginner", ["cloud computing", "cloud concepts", "cloud infrastructure", "cloud platforms", "cloud technologies", "cloud services", "iaas", "saas"], [R.aws, R.msLearn]),
  skill("aws", "Amazon Web Services", "cloud_computing", "intermediate", ["aws", "amazon web services", "ec2"], [R.aws]),
  skill("azure", "Microsoft Azure", "cloud_computing", "intermediate", ["azure", "microsoft azure"], [R.msLearn]),
  skill("gcp", "Google Cloud", "cloud_computing", "intermediate", ["gcp", "google cloud", "google cloud platform"], [R.gcp]),
  skill("containers", "Docker & Kubernetes", "cloud_computing", "advanced", ["docker", "kubernetes", "containers", "containerization"], [R.docker]),
  skill("infrastructure-as-code", "Infrastructure as code", "cloud_computing", "advanced", ["terraform", "infrastructure as code", "ansible", "cloudformation"], [R.terraform]),
  skill("cloud-security", "Cloud security", "cloud_computing", "advanced", ["cloud security"], [R.aws, R.msLearn]),

  // ---------- Risk Management & GRC ----------
  skill("risk-assessment", "Risk assessment & management", "risk_grc", "intermediate", ["risk assessment", "risk assessments", "risk management", "risk analysis", "it risk", "risk register", "technology risk"], [R.nistRmf]),
  skill("nist-frameworks", "NIST frameworks (CSF, 800-53)", "risk_grc", "intermediate", ["nist", "nist csf", "nist 800-53", "nist 800-171", "cybersecurity framework", "risk management framework"], [R.nistCsf, R.nistRmf]),
  skill("iso-27001", "ISO/IEC 27001", "risk_grc", "intermediate", ["iso 27001", "iso/iec 27001", "iso27001", "iso 27002"], [R.nistCsf]),
  skill("soc-2", "SOC 2", "risk_grc", "intermediate", ["soc 2", "soc2", "soc 1"], [R.nistCsf]),
  skill("compliance-auditing", "Compliance & IT audit", "risk_grc", "intermediate", ["compliance", "it audit", "audit", "audits", "auditing", "controls testing", "control testing", "internal controls", "it general controls", "itgc"], [R.nistRmf]),
  skill("security-policies", "Security policies & procedures", "risk_grc", "beginner", ["security policy", "security policies", "policies and procedures", "policy development", "policy review"], [R.cisa]),
  skill("privacy-regulations", "Privacy & regulatory requirements", "risk_grc", "intermediate", ["gdpr", "hipaa", "ccpa", "pci dss", "pci-dss", "sox", "sarbanes-oxley", "ferpa", "glba", "privacy regulations", "fedramp"], [R.cisa]),
  skill("third-party-risk", "Third-party / vendor risk", "risk_grc", "intermediate", ["third-party risk", "third party risk", "vendor risk", "tprm", "vendor assessments", "supplier risk"], [R.nistRmf]),
  skill("grc-tools", "GRC platforms", "risk_grc", "intermediate", ["grc tools", "grc tool", "grc platform", "grc platforms", "archer", "onetrust", "servicenow grc", "auditboard"], [R.nistRmf]),
  skill("business-continuity", "Business continuity & disaster recovery", "risk_grc", "intermediate", ["business continuity", "disaster recovery", "bcp"], [R.cisa]),

  // ---------- Professional Skills ----------
  skill("communication", "Written & verbal communication", "professional", "beginner", ["communication skills", "written and verbal", "verbal and written", "written communication", "verbal communication", "interpersonal skills", "strong communication", "excellent communication"], [R.googleIt]),
  skill("customer-service", "Customer service", "professional", "beginner", ["customer service", "customer support", "customer-facing", "customer facing", "end user support", "end-user support", "user support", "client-facing"], [R.googleIt]),
  skill("teamwork", "Teamwork & collaboration", "professional", "beginner", ["teamwork", "team player", "collaboration", "collaborative", "work in a team", "team environment", "cross-functional"], [R.googleIt]),
  skill("problem-solving", "Problem solving", "professional", "beginner", ["problem solving", "problem-solving", "analytical skills", "critical thinking", "analytical thinking"], [R.cs50]),
  skill("time-management", "Time management", "professional", "beginner", ["time management", "prioritize tasks", "multitask", "multi-task", "organizational skills", "manage multiple"], [R.googleIt]),
  skill("attention-to-detail", "Attention to detail", "professional", "beginner", ["attention to detail", "detail-oriented", "detail oriented"], [R.googleIt]),
  skill("excel", "Excel & spreadsheets", "professional", "beginner", ["microsoft excel", "excel", "spreadsheets", "pivot tables"], [R.msLearn]),
  skill("project-management", "Project management basics", "professional", "intermediate", ["project management", "agile", "scrum", "jira"], [R.googleIt]),
];

export const SKILLS_BY_SLUG: ReadonlyMap<string, SkillDefinition> = new Map(
  SKILL_TAXONOMY.map((definition) => [definition.slug, definition]),
);
