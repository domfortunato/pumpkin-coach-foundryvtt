#!/usr/bin/env python3
"""
Private-infrastructure check: refuses changes, commit messages and tag messages that name the
maintainer's servers, network or machine.

This repository is public and must hold no private infrastructure (CLAUDE.md, first paragraph):
no IP addresses, hostnames, box or VM numbers, SSH or fleet commands, private URLs or local paths.
This check looks for them in what is about to be committed or pushed, commit messages and
annotated tags' messages included, and fails when it finds one. A match is printed to this
terminal only.

Two kinds of match:
  - patterns anyone may read (they name nothing): private IPv4 addresses, container and VM
    numbers (CT or VM and three or four digits), probe-run ids (a date, T, a time and Z), local and
    server paths (a Windows user folder, a Linux home folder, Proxmox's storage and config, /srv),
    SSH and Proxmox commands, the maintainer's ops scripts, hosts under private suffixes (.lan,
    .local, .internal);
  - names (the maintainer's nodes, hosts, domains, account names), from a list kept OUTSIDE the
    repository, one per line, matched as whole words in any case. Not even hashes of them are
    tracked: a short word's hash is undone by trying a word list. The list's path is
    $PUMPKIN_PRIVATE_NAMES, else ~/.config/pumpkin-coach/private-names.txt; without it only the
    patterns are checked, and the check says so.

Besides the files' text and the messages, it reads what else a push publishes: each commit's
author and committer (a commit made where user.email is unset carries the machine's host name),
each annotated tag's tagger, and the name of every ref pushed. Files that are not text are checked
too: a compiled or cache file (`__pycache__/`, `.pyc`) is refused whatever it holds, since Python
writes the source's absolute path into it, and every other binary (pictures, fonts) has its runs of
printable characters checked for the same patterns and names. A text file whose diff git prints as
binary (UTF-16, which Windows PowerShell 5.1's `>` writes, a NUL byte, or a `binary` or `-diff`
attribute) shows no added line, so it is read whole from its blob; a UTF-16 or UTF-32 file is read
through its byte order mark, and a file of a text kind that holds a NUL byte is refused.

Known, allowed matches are listed in tools/dev/private-check.allow by a hash, as the book check's
are. Adding to that list needs the maintainer's say-so.

Usage (python 3):
  python tools/dev/private-check.py --staged      what `git commit` would record (pre-commit hook)
  python tools/dev/private-check.py --worktree    every change since HEAD, untracked files too
  python tools/dev/private-check.py --unpushed    every commit on no remote branch, messages too
  python tools/dev/private-check.py --pre-push    the commits a push sends, messages too, the
                                                  annotated tags it sends and its refs' names (hook stdin)
  python tools/dev/private-check.py --text FILE   a text file, "-" for stdin (a commit message)
  python tools/dev/private-check.py --all         every tracked file, whole, every commit on HEAD
                                                  (message and identities), every annotated tag
                                                  and every ref's name
Exit 0 clean, 1 private infrastructure found, 2 the check could not run.
"""
import codecs
import hashlib
import io
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ALLOW = os.path.join(ROOT, 'tools', 'dev', 'private-check.allow')
NAMES = os.environ.get('PUMPKIN_PRIVATE_NAMES') or os.path.join(os.path.expanduser('~'), '.config', 'pumpkin-coach', 'private-names.txt')
SKIP_PATHS = ('reference/',)
TEXT_EXT = ('.mjs', '.js', '.json', '.hbs', '.css', '.md', '.txt', '.html', '.svg', '.yml', '.yaml', '.py', '.sh', '.gitignore', '.gitattributes', '.allow')
# This file, the lockfile and the allow list are read too (Foundry review #8: they had been skipped
# whole). This file's lines that spell out a pattern may match it: each ends with OWN, which spares
# that line the patterns, never the private names, and only in this file.
SELF = 'tools/dev/private-check.py'
OWN = '# private-check: own pattern'
# Where an email's user name is read, for the patterns only (identity()).
USER_PART = '(user name of)'
# Compiled and cache files carry the absolute path of the source they were made from.
COMPILED = re.compile(r'(?:^|/)__pycache__/|\.py[cod]$', re.I)
# A binary's printable runs: long enough to hold a path or a name, short of noise.
PRINTABLE = re.compile(rb'[\x20-\x7e]{6,}')
# Where a signed tag's signature starts: git takes the last line that opens with one of these.
SIGNATURES = ('-----BEGIN PGP SIGNATURE-----', '-----BEGIN PGP MESSAGE-----', '-----BEGIN SIGNED MESSAGE-----', '-----BEGIN SSH SIGNATURE-----')
# git's scissors line in a commit message file: its comment mark, then this (wt-status.c); see scissors_cut.
SCISSORS = re.compile(r'^(.+?) -{24} >8 -{24}$')
# Every git call reads paths as they are, and every diff names its files in the a/ b/ form, whatever
# this clone's config says (Foundry review #8: diff.noprefix, diff.mnemonicPrefix or a quoted path had
# every added line skipped unread). A diff shows the stored text, not a textconv driver's.
GIT = ('-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false')
DIFF = ('-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/')
# A --numstat listing of the same changes, to find the files whose diff git prints as binary.
STAT = ('--numstat', '-z', '--no-renames', '--no-textconv', '--diff-filter=AM')
# A text file in UTF-16 or UTF-32 opens with its byte order mark (UTF-32's first, as it starts with UTF-16's).
BOMS = ((codecs.BOM_UTF32_LE, 'utf-32'), (codecs.BOM_UTF32_BE, 'utf-32'), (codecs.BOM_UTF16_LE, 'utf-16'),
        (codecs.BOM_UTF16_BE, 'utf-16'), (codecs.BOM_UTF8, 'utf-8-sig'))
# The marks of the wide encodings, whose text no printable run finds.
WIDE_BOMS = tuple(bom for bom, codec in BOMS if codec != 'utf-8-sig')
# The record of a file of a text kind that holds a NUL byte.
NUL = '(nul)'
# git's escapes in a quoted path.
ESCAPES = {'a': 7, 'b': 8, 't': 9, 'n': 10, 'v': 11, 'f': 12, 'r': 13, '"': 34, '\\': 92}

OCTET = r'(?:25[0-5]|2[0-4]\d|1?\d?\d)'
PATTERNS = [
    ('ip', re.compile(rf'(?<![\d.])(?:10\.{OCTET}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.{OCTET}\.{OCTET}(?![\d.]*\d)')),
    ('box', re.compile(r'\b(?:CT|VM|LXC|vmid)[ #-]?\d{3,4}\b', re.I)),
    ('run-id', re.compile(r'\b20\d{6}T\d{6}Z\b')),
    ('path', re.compile(r'(?i)\b[a-z]:[\\/]+(?:users|documents and settings)[\\/]|(?<![\w.])/c/users/|/home/[a-z_][\w-]*/|/mnt/pve\b|/srv/[a-z]|/etc/pve\b')),  # private-check: own pattern
    ('command', re.compile(r'\bssh\s+(?:-\S+\s+)*[\w.-]+@[\w.-]+|\bpct\s+(?:exec|push|pull|enter|snapshot|rollback|start|stop)\b|\bqm\s+(?:start|stop|snapshot|rollback)\b')),
    ('ops-script', re.compile(r'\b(?:fleet-runner|fleet-run|fleet-baseline|deploy-system|setup-conductor|audit-pack-drift)\.sh\b')),
    ('private-host', re.compile(r'\b[\w-]+(?:\.[\w-]+)*\.(?:lan|local|internal|home\.arpa)\b(?!\.)')),
]


class Unparsed(Exception):
    """A diff whose added lines name no file this check could read: refuse rather than pass them unread."""


def norm(s):
    return re.sub(r'\s+', ' ', s).strip().lower()


def key(kind, text):
    return hashlib.sha1(f'{kind}:{norm(text)}'.encode('utf-8')).hexdigest()[:16]


def comment_marks():
    """The marks git puts before a comment line in a message file: '#', and this clone's own when its
    config sets one (core.commentString or core.commentChar; 'auto' may pick any of git's candidates)."""
    marks = {'#'}
    for key in ('core.commentString', 'core.commentChar'):
        got = subprocess.run(['git', 'config', '--get', key], cwd=ROOT, capture_output=True).stdout.decode('utf-8', errors='replace').strip()
        if got == 'auto':
            marks.update('#;@!$%^&|:')
        elif got:
            marks.add(got)
    return marks


def scissors_cut(lines):
    """Where a commit message file's text ends for the check: at the first line of `commit -v`'s diff
    (`diff --git`), when git's scissors line (its own comment mark, then the dashes) stands before it
    with nothing but comment lines between them. The scissors line and those comments are read, and a
    message that ends in comments is read whole: with `-m` or `-F` git keeps every line below such a
    line (Foundry review #11: the text below one went unread into the commit; review #12: so did the
    comment lines after one). What a crafted `-F` message keeps below such a diff line is read where
    the push hook reads each commit's message as git stored it."""
    marks = tuple(comment_marks())
    for i, line in enumerate(lines):
        m = SCISSORS.match(line)
        if not m or m.group(1) not in marks:
            continue
        j = next((k for k in range(i + 1, len(lines)) if not lines[k].startswith(marks)), None)
        if j is not None and lines[j].startswith('diff --git '):
            return j
    return len(lines)


def git(*args):
    return subprocess.run(['git', *GIT, *args], cwd=ROOT, capture_output=True, check=True).stdout


def paths_of(out):
    """A NUL-separated list of paths (git's -z), which git prints unquoted."""
    return [p for p in out.decode('utf-8', errors='replace').split('\0') if p]


def load_names():
    if not os.path.exists(NAMES):
        return None
    names = []
    for line in io.open(NAMES, encoding='utf-8'):
        n = line.split('#', 1)[0].strip()
        if n:
            names.append(n)
    if not names:
        return None
    alts = sorted({re.escape(n) for n in names}, key=len, reverse=True)
    return re.compile(r'(?<![A-Za-z0-9])(' + '|'.join(alts) + r')(?![A-Za-z0-9])', re.I)


def matches(line, names_re):
    found = [(kind, m.group(0)) for kind, rx in PATTERNS for m in rx.finditer(line)]
    if names_re:
        found += [('name', m.group(1)) for m in names_re.finditer(line)]
    return found


def lock_line(text):
    """A lockfile line as read: all but an integrity hash, whose base64 may hold any short word. A
    lockfile made against a private registry names its host in every `resolved` URL."""
    return None if re.match(r'\s*"integrity"\s*:', text) else text


def allow_comment(text):
    """An allow line as read: a hash's comment, which is free text; the hash before it is a hash. Any
    other line is read whole (Foundry review #9: a line with no `#` was skipped, so a name typed in
    place of its hash was committed unread)."""
    m = re.match(r'\s*[0-9a-f]{16}\s*(?:#(.*))?$', text)
    return m.group(1) if m else text


# What is read of a file's line, for the files read only in part.
VIEWS = {'package-lock.json': lock_line, 'tools/dev/private-check.allow': allow_comment}


# --------------------------------------------------------------------------------------------
# What to check, as (where, line number or None, text)
# --------------------------------------------------------------------------------------------

def checked(path):
    return path and not path.startswith(SKIP_PATHS) and (path.lower().endswith(TEXT_EXT) or '.' not in os.path.basename(path))


def files_of(paths, read, binary=()):
    """Each path's own record (its name; a compiled file is refused by it), then, for a file
    that is not text, the printable runs of its bytes (and its text, when a byte order mark says
    UTF-16 or UTF-32), and for a text file in `binary` (whose diff
    git printed as binary, so it showed no added line), its whole text. read(path) gives the bytes,
    or None."""
    for p in paths:
        if not p or p.startswith(SKIP_PATHS):
            continue
        yield '(path)', 0, p
        if checked(p) and p not in binary:
            continue
        data = read(p)
        if not data:
            continue
        if checked(p):
            yield from text_records(p, data)
            continue
        # UTF-16 or UTF-32 has no printable run, so a file in it of a kind off the text list is read
        # through its byte order mark too, whatever its extension (Foundry review #10).
        if data.startswith(WIDE_BOMS):
            yield from text_records(p, data)
        for m in PRINTABLE.finditer(data):
            yield p, None, m.group(0).decode('ascii')


def binaries(stat):
    """The paths a --numstat -z listing counts no lines for: git judged them binary (Foundry review
    #9: a UTF-16 file, a NUL byte or a `-diff` attribute had a text file's diff show no line)."""
    found = []
    for entry in stat.decode('utf-8', errors='replace').split('\0'):
        m = re.match(r'\s*-\t-\t(.+)$', entry, re.S)
        if m:
            found.append(m.group(1))
    return set(found)


def decode(data):
    """A file's text: through its byte order mark when it has one (UTF-16 is what Windows PowerShell
    5.1's `>` and Out-File write), else UTF-8 with its stray bytes replaced, as a diff is read."""
    for bom, codec in BOMS:
        if data.startswith(bom):
            return data.decode(codec, errors='replace')
    return data.decode('utf-8', errors='replace')


def text_records(p, data):
    """A text file's lines, from its bytes. A file of a text kind that still holds a NUL byte is
    refused besides: git judges it binary, so no diff shows its lines (Foundry review #9)."""
    text = decode(data)
    if '\0' in text and p.lower().endswith(TEXT_EXT):
        yield NUL, 0, p
    for i, l in enumerate(text.splitlines(), 1):
        yield p, i, l


def disk(p):
    try:
        with open(os.path.join(ROOT, p), 'rb') as f:
            return f.read()
    except OSError:
        return None


def blob(rev):
    def read(p):
        try:
            return git('show', f'{rev}:{p}')
        except subprocess.CalledProcessError:
            return None
    return read


def changed(*args):
    return paths_of(git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', *args))


def unquote(name):
    """A path as a diff's header prints it: in double quotes, with C escapes and its bytes above
    0x7f in octal, when it holds a character git quotes; and followed by a tab when it holds a space."""
    if name.endswith('\t'):
        name = name[:-1]
    if len(name) < 2 or name[0] != '"' or name[-1] != '"':
        return name
    body, out, i = name[1:-1], bytearray(), 0
    while i < len(body):
        c = body[i]
        if c == '\\' and body[i + 1:i + 2] in ESCAPES:
            out.append(ESCAPES[body[i + 1]])
            i += 2
        elif c == '\\' and re.match(r'[0-7]{3}', body[i + 1:i + 4]):
            out.append(int(body[i + 1:i + 4], 8))
            i += 4
        else:
            out += c.encode('utf-8')
            i += 1
    return out.decode('utf-8', errors='replace')


def added_lines(diff):
    """Each added line. A `+++ ` line is a header only between a `diff ` line and the first hunk, so
    an added line that starts with two pluses is read as one."""
    path, name, line, header = None, None, 0, False
    for raw in diff.decode('utf-8', errors='replace').splitlines():
        if raw.startswith('diff '):
            path, name, header = None, None, True
        elif header and raw.startswith('+++ '):
            name = unquote(raw[4:])
            path = name[2:] if name.startswith('b/') else None
        elif raw.startswith('@@'):
            header = False
            m = re.search(r'\+(\d+)', raw)
            line = int(m.group(1)) if m else 0
        elif header or raw.startswith('\\'):
            continue
        elif raw.startswith('+'):
            if path is None:
                raise Unparsed(f'a diff has added lines under a file it names as {name!r}')
            if checked(path):
                yield path, line, raw[1:]
            line += 1
        elif not raw.startswith('-'):
            line += 1


def whole_files(paths):
    for p in paths:
        if not checked(p):
            continue
        # Text that is not UTF-8 is read with its stray bytes replaced, as a diff is (Foundry review
        # #8: it was skipped), and UTF-16 or UTF-32 through its byte order mark (review #9).
        data = disk(p)
        if data:
            yield from text_records(p, data)


def identity(where, name, email):
    """A name and an email as a commit or a tag publishes them (Foundry review #8: they were not read).
    A commit made where user.email is unset carries git's guess, the login at the machine's host name:
    the name and the part after the @ are read in full. The part before it is read for the patterns
    only (USER_PART): it is the committer's own choice, and the maintainer's own address holds one of
    the private names."""
    user, _, host = email.rpartition('@')
    yield where, None, f'{name} <{host}>'
    if user:
        yield f'{USER_PART} {where}', None, user


def messages(revs):
    """Each commit's message, and its author and committer."""
    for rev in revs:
        an, ae, cn, ce, body = git('log', '-1', '--format=%an%x00%ae%x00%cn%x00%ce%x00%B', rev).decode('utf-8', errors='replace').split('\0', 4)
        yield from identity(f'(author {rev[:7]})', an, ae)
        yield from identity(f'(committer {rev[:7]})', cn, ce)
        for i, l in enumerate(body.splitlines(), 1):
            yield f'(message {rev[:7]})', i, l


def annotation(sha):
    """An annotated tag's message as published: the tag object's header ends at its first blank
    line, and a signed tag's signature is not text anyone wrote."""
    lines = git('cat-file', 'tag', sha).decode('utf-8', errors='replace').partition('\n\n')[2].splitlines()
    starts = [i for i, l in enumerate(lines) if l.startswith(SIGNATURES)]
    return lines[:starts[-1]] if starts else lines


def tag_messages(tags):
    """Each annotated tag's message, from (name, tag object) pairs, and its header's name and
    tagger. A tag's message is as public as a commit's, and the commits a push sends do not hold it."""
    for name, sha in tags:
        head = git('cat-file', 'tag', sha).decode('utf-8', errors='replace').partition('\n\n')[0]
        for l in head.splitlines():
            tagger = re.match(r'tagger (.*?) <([^>]*)>', l)
            if tagger:
                yield from identity(f'(tagger {name})', tagger.group(1), tagger.group(2))
            elif l.startswith('tag '):
                yield f'(tag {name} header)', None, l[4:]
        for i, l in enumerate(annotation(sha), 1):
            yield f'(tag {name})', i, l


def annotated_tags():
    """Every local annotated tag. A lightweight tag is a commit, with no message of its own (its
    commit's message is read with the commits)."""
    out = git('for-each-ref', '--format=%(objecttype) %(objectname) %(refname)', 'refs/tags').decode('utf-8', errors='replace')
    refs = (l.split(' ', 2) for l in out.splitlines() if l)
    return [(ref[len('refs/tags/'):], sha) for kind, sha, ref in refs if kind == 'tag']


def ref_names(names):
    """Each ref's name: a branch or a tag named after a host publishes it."""
    for n in names:
        yield f'(ref {n})', None, n


def from_commits(revs):
    for rev in revs:
        yield from added_lines(git('show', '--format=', *DIFF, rev))
        names = git('show', '--format=', '--name-only', '-z', '--no-renames', '--diff-filter=AM', rev)
        yield from files_of(paths_of(names), blob(rev), binaries(git('show', '--format=', *STAT, rev)))
    yield from messages(revs)


def unpushed():
    return git('rev-list', '--reverse', 'HEAD', '--not', '--remotes').decode().split()


def pre_push(stdin):
    """The commits a push sends, the annotated tags among its refs as (name, tag object), and its
    refs' names, local and remote. A release tag is pushed after its commit is on the remote, so
    its message and its name are all it adds."""
    revs, tags, refs = [], [], []
    for line in stdin.splitlines():
        parts = line.split()
        if len(parts) != 4 or set(parts[1]) == {'0'}:
            continue
        local, remote = parts[1], parts[3]
        refs += [parts[0], parts[2]]
        if git('cat-file', '-t', local).decode().strip() == 'tag':
            tags.append((re.sub(r'^refs/tags/', '', parts[2]), local))
        rng = [local, '--not', '--remotes'] if set(remote) == {'0'} else [f'{remote}..{local}']
        try:
            revs += git('rev-list', '--reverse', *rng).decode().split()
        except subprocess.CalledProcessError:
            revs += git('rev-list', '--reverse', local, '--not', '--remotes').decode().split()
    return revs, tags, refs


def lines_for(mode, arg):
    if mode == '--staged':
        staged = added_lines(git('diff', '--cached', *DIFF))
        files = files_of(changed('--cached'), blob(''), binaries(git('diff', '--cached', *STAT)))
        return (x for gen in (staged, files) for x in gen)
    if mode == '--worktree':
        tracked = added_lines(git('diff', 'HEAD', *DIFF))
        others = paths_of(git('ls-files', '-z', '--others', '--exclude-standard'))
        untracked = whole_files(others)
        files = files_of(changed('HEAD') + others, disk, binaries(git('diff', 'HEAD', *STAT)))
        return (x for gen in (tracked, untracked, files) for x in gen)
    if mode == '--unpushed':
        return from_commits(unpushed())
    if mode == '--pre-push':
        revs, tags, refs = pre_push(sys.stdin.read())
        return (x for gen in (from_commits(revs), tag_messages(tags), ref_names(refs)) for x in gen)
    if mode == '--text':
        text = sys.stdin.read() if arg == '-' else io.open(arg, encoding='utf-8', errors='replace').read()
        # A commit message file, every line of it: `git commit -m` and `-F` keep a line that starts
        # with # (Foundry review #9: such lines were skipped). Below git's scissors line (commit -v)
        # is the diff, which git cuts off; only then (scissors_cut).
        lines = text.splitlines()
        cut = scissors_cut(lines)
        return (('(text)', i, l) for i, l in enumerate(lines[:cut], 1))
    if mode == '--all':
        tracked = paths_of(git('ls-files', '-z'))
        files = whole_files(tracked)
        commits = messages(git('rev-list', 'HEAD').decode().split())
        refs = git('for-each-ref', '--format=%(refname)').decode('utf-8', errors='replace').split()
        return (x for gen in (files, files_of(tracked, disk), commits, tag_messages(annotated_tags()), ref_names(refs)) for x in gen)
    raise SystemExit(__doc__)


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    mode, arg = argv[1], (argv[2] if len(argv) > 2 else None)
    names_re = load_names()
    if names_re is None:
        print('private-check: no private names list (see the docstring); checking the patterns only.', file=sys.stderr)
    allowed = set()
    if os.path.exists(ALLOW):
        for l in io.open(ALLOW, encoding='utf-8'):
            l = l.split('#', 1)[0].strip()
            if l:
                allowed.add(l)
    hits = []
    seen = set()
    for where, line, text in lines_for(mode, arg):
        view = VIEWS.get(where)
        if view:
            text = view(text)
            if text is None:
                continue
        found = matches(text, names_re)
        if where == SELF and text.rstrip().endswith(OWN):
            found = [f for f in found if f[0] == 'name']
        if where.startswith(USER_PART):
            found = [f for f in found if f[0] != 'name']
        if where == '(path)' and COMPILED.search(text):
            found.append(('compiled', text))
        if where == NUL:
            found = [('nul-byte', text)]
        for kind, m in found:
            k = key(kind, m)
            if k in allowed or (where, line, k) in seen:
                continue
            seen.add((where, line, k))
            hits.append((text if where in ('(path)', NUL) else where, line, kind, m))
    if not hits:
        return 0
    print('private-check: private infrastructure found (terminal only; never copy it anywhere public):', file=sys.stderr)
    for where, line, kind, m in hits:
        print(f'  {where}' + (f':{line}' if line else '') + f'  [{kind}] {m}', file=sys.stderr)
    print('Take it out: the repository is public. Box numbers, hosts, IPs, run ids, paths and server '
          'commands belong in the maintainer\'s private notes, and compiled files are never tracked. A '
          '[nul-byte] file is text git judges binary: save it as UTF-8. If a match is not private, ask the '
          'maintainer before allowing it.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv))
    except subprocess.CalledProcessError as err:
        print(f'private-check: git failed ({err}); refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
    except Unparsed as err:
        print(f'private-check: {err}; refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
