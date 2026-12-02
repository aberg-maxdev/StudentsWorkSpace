# -*- coding: utf-8 -*-
from pathlib import Path
root = Path(__file__).resolve().parent
p1 = root / "Aviation_English_I_•_Part_1_Modules_Self-Study_Activity.html"
p2 = (root / "Aviation_English_I_•_Part_2_Modules_Self-Study_Activity.html").read_text(encoding="utf-8")
start = p2.find("    <!-- TAB 2: TECHNICAL FLASHCARDS -->")
end = p2.find("    <!-- FOOTER -->")
panels = p2[start:end]
panels = panels.replace("prevFlashcard()", "prevCard()")
panels = panels.replace("nextFlashcard()", "nextCard()")
panels = panels.replace("toggleMasterCurrentCard()", "toggleLearnedCurrentCard()")
panels = panels.replace("handleFlashcardKey(event)", "handleCardKeydown(event)")
panels = panels.replace("handleQuizReset(this)", "resetQuiz(this)")
panels = panels.replace("handleTfReset(this)", "resetTf(this)")
panels = panels.replace("MODÜL H–M", "MODÜL A–G")
old_btn = '''            <button type="button" class="hb-btn hb-btn--secondary text-sm" onclick="toggleFlashFilter()" id="flash-filter-btn">
              <i class="ti ti-filter" aria-hidden="true"></i>
              <span>Tümü (7)</span>
            </button>
'''
panels = panels.replace(old_btn, "")
t = p1.read_text(encoding="utf-8")
t = t.replace("    </section>\n\n    <!-- SEKME 2:", "    </main>\n\n    <!-- SEKME 2:", 1)
a = t.find("    <!-- SEKME 2:")
b = t.find("    <!-- Footer -->")
if a < 0 or b < 0:
    raise SystemExit(f"p1 splice {a} {b}")
t = t[:a] + panels + t[b:]
p1.write_text(t, encoding="utf-8")
print("ok", a, b)
