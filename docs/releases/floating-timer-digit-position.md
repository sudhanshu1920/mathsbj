# Floating Timer Digit Positioning

- Added independent horizontal (X) and vertical (Y) positioning controls for Compact and Expanded Floating Timer digits.
- Timer digits can be adjusted in 1 dp increments without moving the floating timer capsule, controls, or overlay window.
- Compact and Expanded positions are stored independently and persist through customization changes and overlay recreation.
- Added reset controls to restore the default centered digit positions.
- Added bounds handling to reduce clipping and prevent compact timer digits from overlapping timer controls.

Validation: TypeScript checks, architecture regression checks, lint, unit tests, web build, and Android debug compilation passed in GitHub Actions.
