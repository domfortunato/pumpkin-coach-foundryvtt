#!/usr/bin/env python3
"""
Book-text check: refuses changes that carry text from the Perils & Princesses books.

The repository must hold no rulebook content (CLAUDE.md, "Content policy"). This check compares
what is about to be committed or pushed with the text of the maintainer's own PDFs in
`reference/` (gitignored, never committed) and fails when it finds a match. It holds no book
text itself: the PDFs are read on this machine only, and a match is printed to this terminal
only. On a machine without the PDFs it says so and passes, since there is nothing to compare.

What counts as a match, in an added line, a file's path or a commit's or tag's message:
  - five words in a row that appear in a book, in the same order;
  - a quoted phrase of two words or more that appears in a book;
  - an entry name the books set ("7. Name", "Name: text"), as a whole word or words.
A phrase wrapped across lines counts too: each hunk's added lines, each message and, with --all,
each file are also read as one text. Every file is read but a binary one (a picture's, a font's or
an archive's extension, or a NUL byte in its first 8000 bytes, as git judges it).

Known, allowed matches (the system's own sheet headings, table headings the catalogue anchors
on, the books' titles) are listed in tools/dev/book-check.allow by a hash, never by their
text. Adding to that list needs the maintainer's say-so.

Usage (python 3, and pdftotext from poppler on the PATH):
  python tools/dev/book-check.py --staged        what `git commit` would record (pre-commit hook)
  python tools/dev/book-check.py --worktree      every change since HEAD, untracked files too
  python tools/dev/book-check.py --unpushed      every commit on no remote branch, messages too
  python tools/dev/book-check.py --pre-push      the commits a push sends, messages too, and the
                                                 messages of the annotated tags it sends (hook stdin)
  python tools/dev/book-check.py --text FILE     a text file, "-" for stdin (a commit message)
  python tools/dev/book-check.py --all           every tracked file, whole, every commit message
                                                 and every annotated tag's message
  python tools/dev/book-check.py --bless         --all, then allow every match it found (review first!)
Exit 0 clean (or no PDFs), 1 book text found, 2 the check could not run.
"""
import bisect
import hashlib
import io
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
REFERENCE = os.path.join(ROOT, 'reference')
CACHE = os.path.join(REFERENCE, '.book-check')
ALLOW = os.path.join(ROOT, 'tools', 'dev', 'book-check.allow')
N = 5
SMALL = r"(?:of|the|a|an|and|or|is|in|on|to|for|with|at|by|up)"
STOP = set('of the a an and or is in on to for with at by up if when you your it its this that these those there '
           'then so but not no yes all any each one some what who how why where my we our they she he her his '
           'i are was be can do does did has have had will would may might'.split())
WORD = r"[A-Z][A-Za-z'’\-]+"
NAME_AFTER_NUMBER = re.compile(rf"\b\d{{1,2}}s?\s*[.:\-–—]\s*({WORD}(?:\s+(?:{SMALL}|{WORD})){{0,4}})")
NAME_BEFORE_COLON = re.compile(rf"\b({WORD}(?:\s+(?:{SMALL}|{WORD})){{0,3}}):\s")
QUOTED = re.compile(r'"([^"\n]{4,120})"|\'([^\'\n]{4,120})\'|`([^`\n]{4,120})`')
# A quotation over a line's end opens after no letter and closes before none: across lines, a string's
# closing mark and the next line's apostrophe would otherwise pair as a quotation.
QUOTED_ACROSS = re.compile(r'(?<!\w)(?:"([^"]{4,120})"|\'([^\']{4,120})\'|`([^`]{4,120})`)(?!\w)')
SKIP_PATHS = ('reference/', 'tools/dev/book-check.allow', 'package-lock.json')
# Never read as text: pictures, fonts, archives, compiled files. Any other file is read unless a NUL
# byte in its first 8000 bytes marks it binary, as git judges it (Foundry review #8: a list of text
# extensions had left out the SVGs, the dotfiles and every new kind of text file).
BINARY_EXT = ('.png', '.webp', '.jpg', '.jpeg', '.gif', '.ico', '.ttf', '.otf', '.woff', '.woff2', '.pdf', '.zip', '.gz', '.pyc', '.pyo')
# Every git call reads paths as they are, and every diff names its files in the a/ b/ form, whatever
# this clone's config says (Foundry review #8: diff.noprefix, diff.mnemonicPrefix or a quoted path had
# every added line skipped unread).
GIT = ('-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false')
DIFF = ('-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/')
# Where a signed tag's signature starts: git takes the last line that opens with one of these.
SIGNATURES = ('-----BEGIN PGP SIGNATURE-----', '-----BEGIN PGP MESSAGE-----', '-----BEGIN SIGNED MESSAGE-----', '-----BEGIN SSH SIGNATURE-----')
# A word as words() takes it, found with its place in the text.
TOKEN = re.compile(r"[A-Za-z0-9'’‘]+")
# A line's indent and a comment's or a quotation's mark, left out when lines are joined.
LEAD = re.compile(r'^\s*(?://+|#+|\*+|>+)?\s*')
# git's escapes in a quoted path.
ESCAPES = {'a': 7, 'b': 8, 't': 9, 'n': 10, 'v': 11, 'f': 12, 'r': 13, '"': 34, '\\': 92}


class Unparsed(Exception):
    """A diff whose added lines name no file this check could read: refuse rather than pass them unread."""


def norm(s):
    s = s.replace('’', "'").replace('‘', "'").replace('–', '-').replace('—', '-')
    return re.sub(r'\s+', ' ', s).strip().lower()


def words(s):
    return re.findall(r"[a-z0-9']+", norm(s))


def key(kind, text):
    return hashlib.sha1(f'{kind}:{norm(text)}'.encode('utf-8')).hexdigest()[:16]


def git(*args, input=None):
    return subprocess.run(['git', *GIT, *args], cwd=ROOT, input=input, capture_output=True, check=True).stdout


def paths_of(out):
    """A NUL-separated list of paths (git's -z), which git prints unquoted."""
    return [p for p in out.decode('utf-8', errors='replace').split('\0') if p]


# --------------------------------------------------------------------------------------------
# The books, read once into a cache under reference/ (gitignored like the PDFs)
# --------------------------------------------------------------------------------------------

def book_texts():
    pdfs = sorted(f for f in os.listdir(REFERENCE) if f.lower().endswith('.pdf')) if os.path.isdir(REFERENCE) else []
    if not pdfs:
        return None
    os.makedirs(CACHE, exist_ok=True)
    texts = []
    for f in pdfs:
        src = os.path.join(REFERENCE, f)
        out = os.path.join(CACHE, f[:-4] + '.txt')
        if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
            try:
                subprocess.run(['pdftotext', '-layout', src, out], check=True, capture_output=True)
            except (OSError, subprocess.CalledProcessError) as err:
                print(f'book-check: cannot read {f} with pdftotext ({err}); refusing to pass unchecked', file=sys.stderr)
                sys.exit(2)
        texts.append(io.open(out, encoding='utf-8', errors='replace').read())
    return texts


class Book:
    def __init__(self, texts):
        flat = ' '.join(texts)
        self.flat = norm(flat)
        w = words(flat)
        self.grams = set(' '.join(w[i:i + N]) for i in range(len(w) - N + 1))
        names = set()
        for t in texts:
            for line in t.splitlines():
                for m in NAME_AFTER_NUMBER.finditer(line):
                    names.add(m.group(1).strip())
                for m in NAME_BEFORE_COLON.finditer(line):
                    names.add(m.group(1).strip())
        # A name worth matching: two words or more, or one long word, and at least one word of
        # substance in it: a preposition and an article are prose, not a name.
        keep = set()
        for n in names:
            n = re.sub(r"[\s'’\-]+$", '', n)
            parts = n.split()
            content = [p for p in parts if p.lower() not in STOP and len(p) >= 3]
            if content and (len(parts) >= 2 or len(n) >= 7):
                keep.add(n)
        self.names = keep
        alts = sorted({re.escape(n) for n in keep} | {re.escape(n.title()) for n in keep}, key=len, reverse=True)
        self.name_re = re.compile(r"(?<![A-Za-z])(" + '|'.join(alts) + r")(?![A-Za-z])") if alts else None

    def quoted(self, m):
        q = next(x for x in m.groups() if x is not None)
        qn = norm(re.sub(r'…|\.\.\.', ' ', q)).strip(' .,;:!?')
        return qn if len(qn.split()) >= 2 and len(qn) >= 6 and qn in self.flat else None

    def matches(self, line):
        found = []
        w = words(line)
        for i in range(len(w) - N + 1):
            g = ' '.join(w[i:i + N])
            if g in self.grams:
                found.append(('5w', g))
        for m in QUOTED.finditer(line):
            qn = self.quoted(m)
            if qn:
                found.append(('quote', qn))
        if self.name_re:
            for m in self.name_re.finditer(line):
                found.append(('name', m.group(1)))
        return found

    def across(self, lines):
        """The matches that run over a line's end (Foundry review #8: a book sentence wrapped across
        lines had passed), as (index of the line it starts on, kind, match). The lines are joined
        with a space, each without its indent and a leading comment or quotation mark; what lies
        within one line is left to matches()."""
        parts = [LEAD.sub('', l).rstrip() for l in lines]
        starts, pos = [], 0
        for part in parts:
            starts.append(pos)
            pos += len(part) + 1
        text = ' '.join(parts)

        def at(offset):
            return bisect.bisect_right(starts, offset) - 1

        found = []
        toks = [(m.group(0).replace('’', "'").replace('‘', "'").lower(), at(m.start())) for m in TOKEN.finditer(text)]
        for i in range(len(toks) - N + 1):
            if toks[i][1] != toks[i + N - 1][1]:
                g = ' '.join(t for t, _ in toks[i:i + N])
                if g in self.grams:
                    found.append((toks[i][1], '5w', g))
        for m in QUOTED_ACROSS.finditer(text):
            if at(m.start()) != at(m.end() - 1):
                qn = self.quoted(m)
                if qn:
                    found.append((at(m.start()), 'quote', qn))
        if self.name_re:
            for m in self.name_re.finditer(text):
                if at(m.start()) != at(m.end() - 1):
                    found.append((at(m.start()), 'name', m.group(1)))
        return found


# --------------------------------------------------------------------------------------------
# What to check: blocks of consecutive lines, as (where, first line's number or None, lines)
# --------------------------------------------------------------------------------------------

def checked(path):
    return bool(path) and not path.startswith(SKIP_PATHS) and not path.lower().endswith(BINARY_EXT)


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
    """Each hunk's added lines, as a block. A `+++ ` line is a header only between a `diff ` line and
    the first hunk, so an added line that starts with two pluses is read as one."""
    path, name, line, header, block = None, None, 0, False, None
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
            if block and block[0] == path and block[1] + len(block[2]) == line:
                block[2].append(raw[1:])
            else:
                if block and checked(block[0]):
                    yield tuple(block)
                block = [path, line, [raw[1:]]]
            line += 1
        elif not raw.startswith('-'):
            line += 1
    if block and checked(block[0]):
        yield tuple(block)


def path_blocks(paths):
    """Each path, as a line of its own: a file named after an entry is as public as its text."""
    for p in paths:
        if p and not p.startswith(SKIP_PATHS):
            yield f'(path) {p}', None, [p]


def whole_files(paths, read):
    for p in paths:
        if not checked(p):
            continue
        try:
            data = read(p)
        except (OSError, subprocess.CalledProcessError):
            continue
        # A NUL byte in the first 8000 bytes is git's own mark of a binary file. Text that is not
        # UTF-8 is read with its stray bytes replaced, as a diff is (Foundry review #8: it was skipped).
        if not data or b'\0' in data[:8000]:
            continue
        yield p, 1, data.decode('utf-8', errors='replace').splitlines()


def messages(revs):
    """Each commit's message: the commit-msg hook reads it once, but a rebase, a cherry-pick or a
    clone without the hooks makes commits it never saw, and the push publishes them."""
    for rev in revs:
        body = git('log', '-1', '--format=%B', rev).decode('utf-8', errors='replace')
        yield f'(message {rev[:7]})', 1, body.splitlines()


def annotation(sha):
    """An annotated tag's message as published: the tag object's header ends at its first blank
    line, and a signed tag's signature is not text anyone wrote."""
    lines = git('cat-file', 'tag', sha).decode('utf-8', errors='replace').partition('\n\n')[2].splitlines()
    starts = [i for i, l in enumerate(lines) if l.startswith(SIGNATURES)]
    return lines[:starts[-1]] if starts else lines


def tag_messages(tags):
    """Each annotated tag's message, from (name, tag object) pairs. A tag's message is as public
    as a commit's, and the commits a push sends do not hold it."""
    for name, sha in tags:
        yield f'(tag {name})', 1, annotation(sha)


def annotated_tags():
    """Every local annotated tag. A lightweight tag is a commit, with no message of its own (its
    commit's message is read with the commits)."""
    out = git('for-each-ref', '--format=%(objecttype) %(objectname) %(refname)', 'refs/tags').decode('utf-8', errors='replace')
    refs = (l.split(' ', 2) for l in out.splitlines() if l)
    return [(ref[len('refs/tags/'):], sha) for kind, sha, ref in refs if kind == 'tag']


def from_commits(revs):
    for rev in revs:
        yield from added_lines(git('show', '--format=', *DIFF, rev))
        yield from path_blocks(paths_of(git('show', '--format=', '--name-only', '-z', '--no-renames', '--diff-filter=AM', rev)))
    yield from messages(revs)


def unpushed():
    return git('rev-list', '--reverse', 'HEAD', '--not', '--remotes').decode().split()


def pre_push(stdin):
    """The commits a push sends, and the annotated tags among its refs as (name, tag object). A
    release tag is pushed after its commit is on the remote, so its message is all it adds."""
    revs, tags = [], []
    for line in stdin.splitlines():
        parts = line.split()
        if len(parts) != 4 or set(parts[1]) == {'0'}:
            continue
        local, remote = parts[1], parts[3]
        if git('cat-file', '-t', local).decode().strip() == 'tag':
            tags.append((re.sub(r'^refs/tags/', '', parts[2]), local))
        rng = [local, '--not', '--remotes'] if set(remote) == {'0'} else [f'{remote}..{local}']
        try:
            revs += git('rev-list', '--reverse', *rng).decode().split()
        except subprocess.CalledProcessError:
            revs += git('rev-list', '--reverse', local, '--not', '--remotes').decode().split()
    return revs, tags


def read_worktree(p):
    with open(os.path.join(ROOT, p), 'rb') as f:
        return f.read()


def changed(*args):
    return paths_of(git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', *args))


def blocks_for(mode, arg):
    if mode == '--staged':
        staged = added_lines(git('diff', '--cached', *DIFF))
        return (x for gen in (staged, path_blocks(changed('--cached'))) for x in gen)
    if mode == '--worktree':
        tracked = added_lines(git('diff', 'HEAD', *DIFF))
        untracked = paths_of(git('ls-files', '-z', '--others', '--exclude-standard'))
        return (x for gen in (tracked, whole_files(untracked, read_worktree), path_blocks(changed('HEAD') + untracked)) for x in gen)
    if mode == '--unpushed':
        return from_commits(unpushed())
    if mode == '--pre-push':
        revs, tags = pre_push(sys.stdin.read())
        return (x for gen in (from_commits(revs), tag_messages(tags)) for x in gen)
    if mode == '--text':
        text = sys.stdin.read() if arg == '-' else io.open(arg, encoding='utf-8', errors='replace').read()
        return iter([('(text)', 1, text.splitlines())])
    if mode in ('--all', '--bless'):
        tracked = paths_of(git('ls-files', '-z'))
        commits = messages(git('rev-list', 'HEAD').decode().split())
        return (x for gen in (whole_files(tracked, read_worktree), path_blocks(tracked), commits, tag_messages(annotated_tags())) for x in gen)
    raise SystemExit(__doc__)


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    mode, arg = argv[1], (argv[2] if len(argv) > 2 else None)
    texts = book_texts()
    if texts is None:
        print('book-check: no PDFs in reference/, nothing to compare; passed.')
        return 0
    book = Book(texts)
    allowed = set()
    if os.path.exists(ALLOW):
        for l in io.open(ALLOW, encoding='utf-8'):
            l = l.split('#', 1)[0].strip()
            if l:
                allowed.add(l)
    hits = []
    for where, first, lines in blocks_for(mode, arg):
        found = [(i, kind, m) for i, text in enumerate(lines) for kind, m in book.matches(text)]
        if len(lines) > 1:
            found += book.across(lines)
        for i, kind, m in found:
            k = key(kind, m)
            if k not in allowed:
                hits.append((where, first + i if first else None, kind, m, k))
    if mode == '--bless':
        new = sorted({(h[4], h[0]) for h in hits})
        with io.open(ALLOW, 'a', encoding='utf-8', newline='\n') as f:
            for k, p in new:
                f.write(f'{k}  # {p}\n')
        print(f'book-check: {len(new)} matches allowed in {os.path.relpath(ALLOW, ROOT)}')
        return 0
    if not hits:
        return 0
    print('book-check: text from the books found (terminal only; never copy it anywhere):', file=sys.stderr)
    seen = set()
    for where, line, kind, m, k in hits:
        if (where, line, k) in seen:
            continue
        seen.add((where, line, k))
        print(f'  {where}' + (f':{line}' if line else '') + f'  [{kind}] {m}', file=sys.stderr)
    print('Replace it with invented text. If a match is structure the policy allows (a heading the '
          'catalogue anchors on, a system label), ask the maintainer before allowing it.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv))
    except subprocess.CalledProcessError as err:
        print(f'book-check: git failed ({err}); refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
    except Unparsed as err:
        print(f'book-check: {err}; refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
