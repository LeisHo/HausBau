# Additional Development Instructions (from Leis, 2026-12-12 01:34 EST)

Copied verbatim from the project chat. Treated as part of the original build prompt.

Additional Development Instructions: Code Quality, Scope and Priorities
Implement the complete game described in the original prompt. Prioritise delivering a fully functional, visually polished and cohesive experience in the initial implementation.

1. Preserve Working Systems

* Do not unnecessarily rewrite, replace, refactor or restructure systems that are already working correctly.
* When debugging, identify the specific source of the problem and make the smallest appropriate targeted change.
* Before modifying an existing system, inspect its dependencies and understand how it interacts with the rest of the application.
* Avoid introducing regressions in previously completed functionality.
* Do not repeatedly attempt alternative implementations of something that is already functioning.
* Reuse existing components, utilities and architecture wherever practical.
* If a particular approach fails, investigate why before attempting a different approach. Do not blindly cycle through implementations.

2. Complete the Game Without Sacrificing Quality

* The objective is to deliver the entire game, not merely a prototype or a simplified demonstration.
* Prioritise implementing all the systems and features specified in the original prompt.
* Do not omit, stub out, oversimplify or replace complex features with placeholders simply to finish faster.
* Do not sacrifice visual quality, graphic design, animation quality, gameplay depth or overall polish to reduce implementation time or code complexity.
* In particular, procedural poster generation must produce genuinely attractive, intentional and compositionally sophisticated graphic designs. Do not settle for random geometric shapes, arbitrary colour combinations or generic layouts.
* Gameplay must be genuinely functional, with proper physics, collision handling, puzzle validation and responsive controls. Do not simulate functionality that should actually work.
* Maintain a consistent visual language throughout the application. Typography, spacing, geometry, colour, transitions and interface elements should feel like parts of one deliberately designed product.

3. Implementation Priorities
Work in the following order:

1. Establish a sound application architecture and core systems.
2. Implement the complete gameplay and procedural generation functionality.
3. Implement all required features and interactions.
4. Ensure the visual design and procedural poster output meet the quality expectations of the original prompt.
5. Refine animations, transitions, responsiveness and interaction feedback.
6. Perform integration checks and resolve issues without destabilising working systems.

These priorities are not permission to leave later stages unfinished. The final deliverable must include all of them.

4. Efficient Development and Resource Management

* Work efficiently, but do not confuse efficiency with cutting corners.
* Avoid unnecessary code generation, redundant implementations and repeated rewrites.
* Make sensible architectural decisions early and remain consistent unless a demonstrable problem requires a change.
* Prefer targeted fixes over broad rewrites.
* If a feature is particularly complex, implement it properly rather than quietly removing or weakening its requirements.
* Keep track of completed features so that implementation effort is not wasted revisiting finished work.

5. Final Deliverable
The expected result is a complete, playable, visually polished game that fulfils the original specification.
Do not declare the project complete merely because the application launches or the basic gameplay loop works. The procedural poster generator, colour system, puzzle generation, physics, controls, progression, animations, persistence and responsive interface must all be implemented as specified.
The guiding principle: Build the complete game efficiently, intelligently and without unnecessary rework, but never achieve efficiency by compromising the quality or ambition of the finished product.

## Also requested (same session)

- Build in stop-gaps against running out of usage credits or the computer shutting down: progress checkpoint file, frequent git commits, incremental writes, re-runnable steps, so a later session can resume.
- Keep the logs live during the build so they can be read before the build is finished.
