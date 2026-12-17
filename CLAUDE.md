# Clean Code, before anything else

Every line of code in this project follows Clean Code. The test is one question: can Amit open the file, read it once from top to bottom, and check for himself that it is right? If not, it is not done, even when every check passes.

- **Names say what a thing is or does.** No name needs a comment, or another file, to be understood.
- **A function does one thing,** is short, and stays at one level of detail: it either calls steps or does one step.
- **A file reads from the top down:** the main function first in meaning, then the steps it uses, each near its caller.
- **The plain way wins over the clever one.** No dense one-liners, no nested comprehensions, no expression that must be worked out.
- **No clutter.** No dead code, no unused option, no code for a case nobody has, no comment that repeats the line.
- **Nothing twice.** One rule lives in one place.
- **No hidden effects.** A function changes only what its name says it changes.
- **A test reads as a plain example:** this goes in, that comes out.
- **A change is small enough to check by eye.** A larger one is split, and each part is shown by itself.

When work is shown, say in plain words what each changed file does, where to start reading, and the one command that proves it.

This holds for all code here: `vasishta/`, `benchmark/`, `frontend/`, `desktop/` and `apps/`.

@vasishta/STYLE.md
