#!/usr/bin/env python3
import json, re, os, hashlib, sys
from pathlib import Path
from collections import Counter, defaultdict

ROOT = Path('/home/diphastech/Documents/CCNA/DIPHAS-CCNA-LAB')
SRC_PDF = Path('/home/diphastech/Documents/CCNA/pass-lead dump.pdf')
TXT = Path('/tmp/opencode/pass-lead-dump.txt')
IMG_LIST = Path('/tmp/opencode/ccna_extract_imglist.txt')
OUT_JSON = ROOT/'data/questions.original.json'
OUT_AUDIT = ROOT/'reports/stage-a-audit.json'
OUT_REPORT = ROOT/'reports/STAGE-A-SOURCE-ANALYSIS-REPORT.md'

# --- helpers ---

def clean_text(s):
    if s is None: return ''
    s = s.replace('\r\n','\n').replace('\r','\n')
    # remove form feed
    s = s.replace('\f','\n')
    # remove repeated passleader footer lines
    s = re.sub(r'(?m)^\s*Get Latest & Actual 200-301 Exam\'s Question and Answers from Passleader\.\s*\d*\s*$', '', s)
    s = re.sub(r'(?m)^\s*http://www\.passleader\.com\s*$', '', s)
    # normalize spaces
    s = re.sub(r'[ \t]+',' ', s)
    s = re.sub(r'\n{3,}','\n\n', s)
    return s.strip()

def normalize_for_dedup(s):
    s = clean_text(s).lower()
    s = re.sub(r'\s+',' ', s)
    return s

QUESTION_RE = re.compile(r'(?m)^\s*QUESTION\s+(\d+)\s*$')
ANSWER_RE = re.compile(r'(?m)^\s*Answer:\s*(.*?)\s*$', re.IGNORECASE)
EXPL_RE = re.compile(r'(?m)^\s*Explanation:\s*', re.IGNORECASE)

# option line patterns: "A. ...", "A.   ..."
OPT_RE = re.compile(r'(?m)^([A-H])\.\s+(.*)$')

BANNER_SIZES = {(320,79),(91,40)} # recurring passleader logo/signature

DOMAIN_RULES = [
    ('Network Fundamentals', [
        (r'\bosi\b|\btcp/?ip model\b|\bthree-tier\b|\btwo-tier\b|\bspine[- ]leaf\b|\bwan\b|\blan\b|\bwlan\b|\bsoho\b|\bon-premis', 1.0),
        (r'\bfirewall\b|\bips\b|\bids\b|\bwlc\b|\baccess point\b|\bendpoint\b|\bserver\b|\bpoe\b(?!.*security)', 0.6),
        (r'\b(copper|fiber|single-mode|multimode|sfp|gbic)\b', 0.9),
        (r'\b(tcp|udp)\b.*\b(port|header|connection|reliable)\b|\bcompare tcp|udp\b', 1.0),
        (r'\b(ipv4|ipv6) address\b|\bsubnet\b|\bprivate address\b|\brfc 1918\b|\bprefix\b|\bslash notation\b', 0.8),
        (r'\b(virtualization|vm|container|hypervisor|vrf)\b', 0.9),
    ]),
    ('Network Access', [
        (r'\bvlan\b|\btrunk\b|\b802\.1q\b|\bnative vlan\b|\baccess port\b|\bvoice vlan\b', 1.0),
        (r'\b(stp|rstp|pvst|spanning[- ]tree|root bridge|portfast|bpdu guard)\b', 1.0),
        (r'\b(etherchannel|lacp|pagp|port-channel)\b', 1.0),
        (r'\b(cdp|lldp)\b', 1.0),
        (r'\b(wlan|wireless|ssid|wpa2|wpa3|wpa\b|wep\b|802\.11|ap mode|wlc|capwap|flexconnect)\b', 1.0),
        (r'\b(mac address table|switching|frame forwarding|collision domain|broadcast domain)\b', 0.7),
        (r'\binter[- ]?switch\b|\bdefault gateway on switch\b', 0.7),
    ]),
    ('IP Connectivity', [
        (r'\b(static route|default route|floating static|route table|routing table|next hop|administrative distance|metric|longest prefix)\b', 1.0),
        (r'\b(ospf|ospfv2|single-area ospf|router-id|dr\b|bdr\b|neighbor adjacency|point-to-point ospf|broadcast ospf)\b', 1.0),
        (r'\b(hsrp|fhrp|first hop redundancy|virtual ip)\b', 1.0),
        (r'\b(router-on-a-stick|intervlan routing|inter-vlan)\b', 0.9),
        (r'\b(ip route|gateway of last resort)\b', 1.0),
    ]),
    ('IP Services', [
        (r'\b(nat|pat|inside source|overload|static nat|pool)\b', 1.0),
        (r'\b(ntp|network time protocol)\b', 1.0),
        (r'\b(dhcp|dns|domain name system|ip helper|dhcp relay)\b', 1.0),
        (r'\b(snmp|syslog|netflow|ftp|tftp|qos|quality of service|marking|queuing|congestion|policing|shaping|dscp|cos)\b', 1.0),
        (r'\b(ssh|telnet|banner|ntp server)\b', 0.6),
    ]),
    ('Security Fundamentals', [
        (r'\b(acl|access control list|standard acl|extended acl|named acl|wildcard mask)\b', 1.0),
        (r'\b(port security|sticky mac|violation|errdisable)\b', 1.0),
        (r'\b(dhcp snooping|dynamic arp inspection|dai|802\.1x|radius|aaa|authentication|authorization|accounting)\b', 1.0),
        (r'\b(vpn|ipsec|site-to-site|remote access vpn|tunnel mode|transport mode)\b', 1.0),
        (r'\b(security program|threat|vulnerability|exploit|malware|phishing|dos|ddos|social engineering)\b', 1.0),
        (r'\b(wpa2|wpa3|psk|enterprise)\b', 0.7),
        (r'\b(password|enable secret|service password|login local)\b', 0.7),
    ]),
    ('Automation and Programmability', [
        (r'\b(sdn|controller|control plane|data plane|northbound|southbound|dna center|cisco dna|aci)\b', 1.0),
        (r'\b(rest api|api\b|json|yaml|xml|crud|http verb|get\b|post\b|put\b|patch\b|delete\b)\b', 1.0),
        (r'\b(ansible|puppet|chef|terraform)\b', 1.0),
        (r'\b(python|script|automation|programmability|intent-based|cicd|configuration management)\b', 0.8),
        (r'\b(ai|machine learning|predictive)\b', 0.4),
    ]),
]

# objective hints (simplified mapping)
OBJECTIVE_HINTS = [
    (r'\bosi\b|tcp/?ip model', 'Network Fundamentals', '1.1/1.3'),
    (r'\bcollision domain|broadcast domain', 'Network Fundamentals', '1.4'),
    (r'\b(spanning[- ]tree|stp|rstp)', 'Network Access', '2.5'),
    (r'\b(etherchannel|lacp|pagp)', 'Network Access', '2.4'),
    (r'\bvlan|trunk|802\.1q', 'Network Access', '2.1/2.2'),
    (r'\b(cdp|lldp)', 'Network Access', '2.3'),
    (r'\b(wlan|wireless|ssid|wpa|802\.11|wlc)', 'Network Access', '2.6-2.9'),
    (r'\b(static route|default route|routing table|administrative distance)', 'IP Connectivity', '3.1-3.3'),
    (r'\bospf', 'IP Connectivity', '3.4'),
    (r'\bhsrp|fhrp', 'IP Connectivity', '3.5'),
    (r'\bnat|pat', 'IP Services', '4.1'),
    (r'\bntp', 'IP Services', '4.2'),
    (r'\bdhcp|dns', 'IP Services', '4.3'),
    (r'\bsnmp|syslog', 'IP Services', '4.4-4.5'),
    (r'\bqos', 'IP Services', '4.7'),
    (r'\bssh', 'IP Services', '4.8'),
    (r'\bacl|access control list', 'Security Fundamentals', '5.1-5.4'),
    (r'\bport security|dhcp snooping|dynamic arp inspection|802\.1x|aaa', 'Security Fundamentals', '5.6-5.9'),
    (r'\bvpn|ipsec', 'Security Fundamentals', '5.5'),
    (r'\bsecurity program|threat|malware|phishing', 'Security Fundamentals', '5.10'),
    (r'\b(sdn|controller|dna center|rest api|json|ansible|puppet|chef|automation)', 'Automation and Programmability', '6.x'),
]

def classify_domain(text):
    t = text.lower()
    scores = Counter()
    for domain, rules in DOMAIN_RULES:
        for pat, w in rules:
            if re.search(pat, t, re.IGNORECASE):
                scores[domain] += w
    if not scores:
        return 'Network Fundamentals', 0.2, ['needs-manual-review']
    domain, score = scores.most_common(1)[0]
    # confidence heuristic
    total = sum(scores.values())
    conf = min(0.99, score / max(total,1) * (1.0 if score >= 1.0 else 0.6))
    tags = []
    if score < 1.0 or (len(scores)>1 and scores.most_common(2)[1][1] >= score*0.7):
        tags.append('needs-manual-review')
    # objective hints
    for pat, d, obj in OBJECTIVE_HINTS:
        if re.search(pat, t, re.IGNORECASE):
            tags.append(f'obj:{obj}')
            # don't override strong domain, but record
    # dedupe tags
    seen=set(); out=[]
    for x in tags:
        if x not in seen: out.append(x); seen.add(x)
    return domain, round(conf,3), out

def classify_difficulty(text, fmt, domain):
    t = text.lower()
    score = 0
    # length/complexity
    if len(text) > 1200: score += 1
    if len(text) > 2200: score += 1
    # concepts
    if fmt in ('drag-and-drop','matching','ordering','simulation','scenario'): score += 1
    if re.search(r'\b(configure|configuration|output|verify|troubleshoot|which command|show )\b', t): score += 1
    if re.search(r'\b(ospf|eigrp|nat|acl|stp|hsrp|ipsec|aaa|qos|subnet|vlsm|summariz|wildcard)\b', t): score += 1
    if re.search(r'\b(two|three|which two|which three|choose two|choose three)\b', t): score += 0.5
    if re.search(r'\b(refer to the exhibit)\b', t): score += 0.5
    # hard topics
    if re.search(r'\b(ipsec|aaa|radius|802\.1x|qos|json|api|sdn|subnet|ospf.*neighbor|troubleshoot)\b', t): score += 0.5
    # easy cues
    if re.search(r'\b(what is the purpose|which statement describes|which term|definition|what does .* stand for)\b', t): score -= 0.5
    if score <= 0.5: return 'Beginner'
    if score <= 1.5: return 'Easy'
    if score <= 2.5: return 'Intermediate'
    if score <= 3.5: return 'Advanced'
    return 'Expert'

def detect_format(text, options, answer, has_exhibit_ref, img_count):
    t = text.lower()
    ans = (answer or '').strip()
    # simulation
    if re.search(r'(?m)^\s*simulation\b', t) or 'simulation' in t[:120].lower():
        return 'simulation'
    # drag and drop / matching / ordering cues
    if 'drag and drop' in t or 'drag drop' in t:
        # try distinguish matching vs ordering
        if re.search(r'order|sequence|steps', t): return 'ordering'
        return 'drag-and-drop'
    if re.search(r'match (the|each)', t):
        return 'matching'
    # CLI / output
    if re.search(r'\b(show |running-config|ip route|interface g|interface f|switchport |router ospf|line con|enable secret)\b', t) and re.search(r'\b(command|output|configuration|configure|which command)\b', t):
        return 'cli-interpretation'
    # fill in blank
    if re.search(r'fill in the blank|_____|complete the command', t):
        return 'fill-in-the-blank'
    # multi/single MCQ
    if options:
        letters = re.findall(r'[A-H]', ans.upper())
        # also detect "Choose two" in text
        choose_n = re.search(r'choose (two|three|four|2|3|4)', t)
        if len(letters) > 1 or choose_n:
            return 'multiple-answer-mcq'
        return 'single-answer-mcq'
    # no options but has exhibit/topology/scenario
    if has_exhibit_ref or img_count>0:
        return 'scenario-based'
    return 'scenario-based'

def parse_options(block_text):
    # extract option lines in order; handle multi-line options
    lines = block_text.split('\n')
    options = []
    current = None
    for line in lines:
        m = OPT_RE.match(line)
        if m:
            if current: options.append(current)
            current = {'letter': m.group(1).upper(), 'text': m.group(2).strip()}
        else:
            # continuation of option (if indented or next line before Answer/Explanation/QUESTION)
            if current:
                stripped = line.strip()
                if not stripped:
                    # allow blank line inside? end option
                    options.append(current); current=None
                    continue
                if re.match(r'^(Answer:|Explanation:|QUESTION\s+\d+|Get Latest|http://www\.passleader)', stripped, re.IGNORECASE):
                    options.append(current); current=None
                else:
                    # continuation
                    current['text'] = (current['text'] + ' ' + stripped).strip()
    if current: options.append(current)
    # de-dupe by letter keeping first (some parsing noise)
    seen=set(); uniq=[]
    for o in options:
        if o['letter'] in seen: continue
        seen.add(o['letter']); uniq.append(o)
    return uniq

def parse_answer(block_text):
    m = ANSWER_RE.search(block_text)
    if not m: return ''
    ans = m.group(1).strip()
    # sometimes answer is on next line(s) for drag-drop; capture until Explanation/QUESTION/footer
    if not ans:
        # look ahead
        tail = block_text[m.end():]
        # take until Explanation or QUESTION or footer
        m2 = re.search(r'(?m)^(Explanation:|QUESTION\s+\d+|Get Latest & Actual|http://www\.passleader\.com)', tail)
        ans = clean_text(tail[:m2.start()] if m2 else tail[:500])
    return ans.strip()

def parse_explanation(block_text):
    m = EXPL_RE.search(block_text)
    if not m: return ''
    tail = block_text[m.end():]
    # stop at next QUESTION marker handled by caller; but also strip footers
    return clean_text(tail)

def extract_questions(text):
    markers = list(QUESTION_RE.finditer(text))
    questions = []
    for i,m in enumerate(markers):
        qnum = int(m.group(1))
        start = m.start()
        end = markers[i+1].start() if i+1 < len(markers) else len(text)
        raw = text[start:end]
        block = clean_text(raw)
        # remove leading QUESTION line
        body = re.sub(r'(?m)^\s*QUESTION\s+\d+\s*', '', block, count=1).strip()
        # split into prompt / answer / explanation
        ans = parse_answer(body)
        explanation = parse_explanation(body)
        # prompt is body before Answer:
        ans_match = ANSWER_RE.search(body)
        prompt = body[:ans_match.start()].strip() if ans_match else body.strip()
        # options from prompt area
        options = parse_options(prompt)
        # prompt text without option lines
        prompt_no_opts = prompt
        if options:
            # remove option lines from prompt for clean prompt
            lines = []
            for line in prompt.split('\n'):
                if OPT_RE.match(line):
                    continue
                # also skip continuation lines that were captured as options? simple heuristic
                if re.match(r'^\s*$', line):
                    lines.append(line); continue
                # if line starts with letter+space not dot form but was option
                lines.append(line)
            # better: cut at first option
            first_opt = OPT_RE.search(prompt)
            if first_opt:
                prompt_no_opts = prompt[:first_opt.start()].strip()
        has_exhibit = bool(re.search(r'refer to the exhibit', prompt, re.IGNORECASE))
        fmt = detect_format(prompt, options, ans, has_exhibit, 0)
        qtext_for_class = prompt_no_opts + ' ' + ' '.join(o['text'] for o in options)
        domain, conf, tags = classify_domain(qtext_for_class)
        difficulty = classify_difficulty(qtext_for_class, fmt, domain)
        qid = f"DUMP-Q{qnum:04d}"
        questions.append({
            'id': qid,
            'source': 'ORIGINAL_DUMP',
            'originalNumber': qnum,
            'originalWording': prompt_no_opts,
            'presentationWording': prompt_no_opts,
            'options': options,
            'originalAnswer': ans,
            'answerKey': ans,
            'proposedCorrectedAnswer': None,
            'verifiedAnswer': None,
            'verificationStatus': 'UNVERIFIED',
            'verificationEvidence': [],
            'originalExplanation': explanation,
            'improvedExplanation': None,
            'reviewerNotes': [],
            'primaryDomain': domain,
            'secondaryTags': tags,
            'classificationConfidence': conf,
            'difficulty': difficulty,
            'difficultyNote': 'Estimated educational classification, not an official Cisco designation.',
            'format': fmt,
            'hasExhibitReference': has_exhibit,
            'images': [],
            'sourceReference': {'file': SRC_PDF.name, 'questionNumber': qnum},
            'flags': {
                'missingAnswer': not bool(ans),
                'missingExplanation': not bool(explanation),
                'missingOptions': (fmt in ('single-answer-mcq','multiple-answer-mcq') and len(options) < 2),
                'ambiguous': ('needs-manual-review' in tags),
            }
        })
    return questions

def main():
    text = TXT.read_text(errors='ignore')
    questions = extract_questions(text)
    # duplicate detection by normalized prompt+options
    seen = {}
    dupes = []
    for q in questions:
        key = normalize_for_dedup(q['originalWording']) + '||' + '|'.join(o['letter']+':'+normalize_for_dedup(o['text']) for o in q['options'])
        h = hashlib.sha1(key.encode()).hexdigest()
        q['contentHash'] = h
        if h in seen:
            dupes.append({'id': q['id'], 'originalNumber': q['originalNumber'], 'duplicateOf': seen[h]})
            q['flags']['possibleDuplicate'] = True
            q['duplicateOf'] = seen[h]
        else:
            seen[h] = q['id']
            q['flags']['possibleDuplicate'] = False
            q['duplicateOf'] = None

    # mark missing/format issues
    for q in questions:
        if q['flags']['missingAnswer']:
            q['verificationStatus'] = 'INCOMPLETE'
        if q['format'] in ('drag-and-drop','matching','ordering','simulation') and not q['originalAnswer'] and not q['options']:
            # drag-drop answers sometimes are image-only; mark incomplete
            q['flags']['answerMayBeImageOnly'] = True
        else:
            q['flags']['answerMayBeImageOnly'] = False

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(questions, ensure_ascii=False, indent=2))

    # audit
    nums = [q['originalNumber'] for q in questions]
    numset = set(nums)
    missing_nums = [n for n in range(min(nums), max(nums)+1) if n not in numset] if nums else []
    # duplicate question numbers
    num_counts = Counter(nums)
    dup_nums = {str(k):v for k,v in num_counts.items() if v>1}

    domain_dist = Counter(q['primaryDomain'] for q in questions)
    diff_dist = Counter(q['difficulty'] for q in questions)
    fmt_dist = Counter(q['format'] for q in questions)
    ver_dist = Counter(q['verificationStatus'] for q in questions)
    src_dist = Counter(q['source'] for q in questions)

    missing_answer = [q['id'] for q in questions if q['flags']['missingAnswer']]
    missing_expl = [q['id'] for q in questions if q['flags']['missingExplanation']]
    missing_opts = [q['id'] for q in questions if q['flags']['missingOptions']]
    exhibit = [q['id'] for q in questions if q['hasExhibitReference']]
    manual_review = [q['id'] for q in questions if q['flags']['ambiguous']]
    answer_image_only = [q['id'] for q in questions if q['flags'].get('answerMayBeImageOnly')]
    possible_dupes = [q['id'] for q in questions if q['flags'].get('possibleDuplicate')]

    audit = {
        'sourceFile': str(SRC_PDF),
        'sourceFileSizeBytes': SRC_PDF.stat().st_size,
        'pdfPages': 1009,
        'extractionMethod': 'pdftotext -layout + python rule parser (Stage A initial extraction)',
        'totalQuestionMarkersFound': len(nums),
        'uniqueQuestionNumbers': len(numset),
        'questionRange': {'min': min(nums) if nums else None, 'max': max(nums) if nums else None},
        'missingQuestionNumbers': missing_nums,
        'duplicateQuestionNumbers': dup_nums,
        'totalExtractedRecords': len(questions),
        'sourceDistribution': dict(src_dist),
        'domainDistribution': dict(domain_dist),
        'difficultyDistribution': dict(diff_dist),
        'formatDistribution': dict(fmt_dist),
        'verificationStatusDistribution': dict(ver_dist),
        'questionsWithExhibitReference': len(exhibit),
        'missingAnswers': {'count': len(missing_answer), 'ids': missing_answer[:50]},
        'missingExplanations': {'count': len(missing_expl), 'ids': missing_expl[:50]},
        'missingOptionsForMCQ': {'count': len(missing_opts), 'ids': missing_opts[:50]},
        'possibleDuplicateContent': {'count': len(possible_dupes), 'items': dupes[:50]},
        'needsManualReview': {'count': len(manual_review), 'ids': manual_review[:80]},
        'answerMayBeImageOnly': {'count': len(answer_image_only), 'ids': answer_image_only[:50]},
        'notes': [
            'Original dump preserved untouched; extraction is read-only.',
            'Question 813 is missing from source numbering sequence.',
            'Question 913 appears twice in source with different content (one collision/broadcast domain question, one OSPF exhibit question). Both extracted as separate markers but share original number; IDs assigned by occurrence need manual reconciliation.',
            'Many drag-and-drop/ordering answers are image-based in the PDF; text extraction may not capture answer placement. These are flagged.',
            'Domain/difficulty classification is heuristic and requires manual review for low-confidence items.',
            'No answer was changed. Verification status defaults to UNVERIFIED (or INCOMPLETE when answer missing).',
            'Supplementary question bank not created in Stage A (policy defined in report).'
        ]
    }
    OUT_AUDIT.write_text(json.dumps(audit, ensure_ascii=False, indent=2))
    print(json.dumps({k:v for k,v in audit.items() if k not in ('notes',)}, indent=2))
    print('NOTES:')
    for n in audit['notes']: print('-', n)

if __name__ == '__main__':
    main()
