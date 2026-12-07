# Records demo.gif and demo.mp4. Run `vhs demo.tape` in this folder, on a clean checkout.
Output "demo.gif"
Output "demo.mp4"

Set Shell "bash"
Set FontSize 20
Set Width 1440
Set Height 900
Set Margin 30
Set MarginFill "#1e1e2e"
Set Padding 20
Set TypingSpeed 15ms
Set Theme "Catppuccin Mocha"

Hide
Type "export PS1='$ ' FORCE_COLOR=1 && npm install --silent --no-audit --no-fund && rm -rf node_modules/.cache/frontrun && clear"
Enter
Sleep 15s
Show

Type "# A full passing run records which lines each test runs."
Enter
Type "npx jest 2>&1 | grep -E 'frontrun|PASS|FAIL|^  [A-Z]|✓|✕'"
Enter
Wait /\$\s*$/
Sleep 1s

Hide
Type "clear"
Enter
Sleep 500ms
Show

Type "# Break the discount: 20% instead of 10%."
Enter
Type "sed -i '' 's|subtotal / 10|subtotal / 5|' src/discount.js"
Enter
Type "git diff --color -U0 src | tail -2"
Enter
Wait /\$\s*$/
Type "# Run only the likely tests."
Enter
Type "FRONTRUN_ONLY=likely npx jest 2>&1 | grep -E 'frontrun|PASS|FAIL|^  [A-Z]|✓|✕'"
Enter
Wait /\$\s*$/
Type "# Only the 3 test files that cover the changed line ran, and they failed."
Enter
Sleep 1s

Hide
Type "clear"
Enter
Sleep 500ms
Show

Type "# Run all the tests."
Enter
Type "npx jest 2>&1 | grep -E 'frontrun|PASS|FAIL|^  [A-Z]|✓|✕'"
Enter
Wait /\$\s*$/
Type "# Frontrun ran them first, and they failed again."
Enter
Sleep 1s

Hide
Type "clear"
Enter
Sleep 500ms
Show

Type "# Undo it, and run all the tests."
Enter
Type "git checkout -- src/discount.js"
Enter
Type "npx jest 2>&1 | grep -E 'frontrun|PASS|FAIL|^  [A-Z]|✓|✕'"
Enter
Wait /\$\s*$/
Type "# Fixed: all the tests pass. The tests that just failed ran first."
Enter
Sleep 1s

Hide
Type "git checkout -- src/discount.js"
Enter
Sleep 1s
