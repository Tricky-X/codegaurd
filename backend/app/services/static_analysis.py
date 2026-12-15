import ast
import re
import shutil
import subprocess

from app.schemas import Finding


def analyze_javascript_syntax(code: str) -> Finding | None:
    node_path = shutil.which("node")
    if node_path is None:
        return None

    try:
        result = subprocess.run(
            [node_path, "--input-type=module", "--check", "-"],
            input=code,
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return Finding(
            severity="info",
            message="JavaScript syntax check timed out",
            explanation="The local syntax checker did not finish within three seconds.",
            suggestion="Try checking a smaller source file.",
        )

    if result.returncode == 0:
        return None

    output = result.stderr or result.stdout
    line_match = re.search(r"\[stdin\]:(\d+)", output)
    syntax_message = next(
        (line.strip() for line in output.splitlines() if line.strip().startswith("SyntaxError:")),
        "JavaScript syntax error",
    )
    return Finding(
        line=int(line_match.group(1)) if line_match else None,
        severity="error",
        message=syntax_message.removeprefix("SyntaxError:").strip(),
        explanation="The JavaScript parser could not parse this source, so it will not run.",
        suggestion="Check the reported line for missing or unexpected tokens, brackets, or punctuation.",
    )


def analyze_python(code: str) -> list[Finding]:
    findings: list[Finding] = []
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        findings.append(
            Finding(
                line=exc.lineno,
                severity="error",
                message=exc.msg,
                explanation="Python could not parse this statement, so the file will not run.",
                suggestion="Check the syntax near this line, including indentation, brackets, and colons.",
            )
        )
        return findings

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            name = node.func.id if isinstance(node.func, ast.Name) else ""
            if name == "eval":
                findings.append(
                    Finding(
                        line=node.lineno,
                        severity="warning",
                        message="Use of eval()",
                        explanation="eval() executes a string as code and can enable arbitrary code execution.",
                        suggestion="Parse the expected data format explicitly, for example with json.loads().",
                    )
                )
            elif name == "exec":
                findings.append(
                    Finding(
                        line=node.lineno,
                        severity="warning",
                        message="Use of exec()",
                        explanation="exec() runs dynamically constructed code and is difficult to validate safely.",
                        suggestion="Replace dynamic execution with explicit functions or a safe data-driven mapping.",
                    )
                )

        if isinstance(node, ast.ExceptHandler) and node.type is None:
            findings.append(
                Finding(
                    line=node.lineno,
                    severity="warning",
                    message="Bare except clause",
                    explanation="This catches every exception, including interrupts, and can hide unexpected failures.",
                    suggestion="Catch the specific exception types this block is expected to handle.",
                )
            )

        if isinstance(node, ast.FunctionDef) and len(node.body) > 40:
            findings.append(
                Finding(
                    line=node.lineno,
                    severity="info",
                    message=f"Large function: {node.name}",
                    explanation="Long functions are harder to test and maintain.",
                    suggestion="Consider extracting cohesive sections into smaller functions.",
                )
            )
    if not findings:
        findings.append(
            Finding(
                severity="info",
                message="No basic static issues found",
                explanation="The lightweight checks did not find common Python syntax-pattern issues.",
                suggestion="Run a Python linter and your test suite for deeper validation.",
            )
        )
    return findings


def analyze_code(code: str, language: str) -> list[Finding]:
    if language == "python":
        return analyze_python(code)
    if language == "javascript":
        syntax_finding = analyze_javascript_syntax(code)
        if syntax_finding:
            return [syntax_finding]

    findings: list[Finding] = []
    if language in {"javascript", "c", "cpp"}:
        pairs = {"(": ")", "[": "]", "{": "}"}
        stack: list[tuple[str, int]] = []
        quote: str | None = None
        escaped = False
        for line_number, line in enumerate(code.splitlines(), start=1):
            for char in line:
                if quote:
                    if escaped:
                        escaped = False
                    elif char == "\\":
                        escaped = True
                    elif char == quote:
                        quote = None
                    continue
                if char in {"'", '"', "`"}:
                    quote = char
                elif char in pairs:
                    stack.append((char, line_number))
                elif char in pairs.values():
                    if not stack or pairs[stack[-1][0]] != char:
                        findings.append(
                            Finding(
                                line=line_number,
                                severity="error",
                                message=f"Unexpected closing delimiter: {char}",
                                explanation="The closing bracket does not match the most recent opening bracket.",
                                suggestion="Pair this delimiter with the correct opening bracket.",
                            )
                        )
                        break
                    stack.pop()
        if stack:
            opener, line_number = stack[-1]
            findings.append(
                Finding(
                    line=line_number,
                    severity="error",
                    message=f"Unclosed delimiter: {opener}",
                    explanation="A bracket or brace was opened but not closed.",
                    suggestion=f"Add the matching closing delimiter: {pairs[opener]}.",
                )
            )

    lines = code.splitlines()
    if language == "javascript":
        for line_number, line in enumerate(lines, start=1):
            if re.search(r"\bvar\b", line):
                findings.append(
                    Finding(
                        line=line_number,
                        severity="info",
                        message="Consider replacing var",
                        explanation="var has function scope and can behave unexpectedly inside blocks.",
                        suggestion="Prefer const for values that do not change, or let for reassigned values.",
                    )
                )
            if "==" in line and "===" not in line and "!=" not in line:
                findings.append(
                    Finding(
                        line=line_number,
                        severity="info",
                        message="Loose equality comparison",
                        explanation="Loose equality applies type coercion, which may produce surprising comparisons.",
                        suggestion="Use === when you want to compare both value and type.",
                    )
                )
    if not findings:
        findings.append(
            Finding(
                severity="info",
                message="No basic static issues found",
                explanation="The lightweight checks did not find common syntax-pattern issues.",
                suggestion="Run the language compiler, linter, and tests for deeper validation.",
            )
        )
    return findings
