# Wormhole: how it works and what's next

A static page on GitHub Pages: three.js, one canvas, a small panel. You walk around in first person, like in [Lightspeed](https://github.com/1danielcoelho/Lightspeed), and light is followed ray by ray, like in [Blackhole](https://github.com/1danielcoelho/Blackhole).

## The shape of space

This is the kind of wormhole made for *Interstellar* ([James, von Tunzelmann, Franklin and Thorne, 2015](https://arxiv.org/abs/1502.03809)), after Morris and Thorne. Each distance `l` from its middle belongs to a sphere with radius `r(l)`, and the metric is `-dt² + dl² + r(l)² dΩ²`. In flat space `r` would shrink to zero. Here it stops at the throat, stays the same for its length, and grows again on the other side.

- **Three sliders:** the length and the radius of the throat, and how wide the part is in which it opens up into ordinary space.
- **Flat outside:** in the paper space only gets flatter and flatter. Here it is exactly flat outside a ball around each mouth. That way both mouths can be in the same world, without any approximation.
- **No horizon:** unlike with a black hole, nothing stops you from coming back. So the grids are on the spheres in the middle and at both ends of the throat.
- **No effect on time:** clocks run the same everywhere, nothing is red- or blueshifted, and nothing gets pulled in. With real gravity in the throat that would be different, but this is the simplest wormhole you could walk through. At this size, light also arrives practically at once. So the effects to switch off are the curvature of space and what it does to gravity.
- **Not possible as far as we know:** it needs matter with negative energy to stay open.

## The core idea

Each pixel follows one ray backwards. Outside the balls it is a straight line, so a single step finds what it hits. In a ball, light stays in one plane through the middle, which leaves two simple equations for `l` and the angle. Those are solved in small steps, and each step looks for things in the way.

- **One loop:** a round is either one straight stretch or one small step, and both share the code that looks for things. A ray towards the sun is just another round. Written as separate functions, the same shader took 27 instead of 2 seconds to compile.
- **Things in the wormhole:** the bridge and the people are ordinary boxes and planes in coordinates that go on smoothly through the throat (`Wormhole.chart`). Outside they are the usual ones.
- **Orientation:** going in at the east of mouth A leads out at the west of mouth B, so that you go on in the same direction. This is also what keeps you from coming out mirrored.
- **You:** the player has a place, a way up and a heading, and moving carries the directions along as curved space demands (`Wormhole.move`). If you don't walk exactly in the middle, going straight ahead turns you a little away from the bridge. That is real.
- **Flying:** without a floor there is no up either. Fly in from above and you come out of the other mouth going up. The view keeps its direction, and only turns upright again slowly.
- **Without curved space,** the mouths are flat round doorways (`Doorways`). A throat only fits into curved space, so there is none: whatever goes into one doorway comes straight out of the other. When space changes, you keep your place and direction relative to the bridge.
- **Gravity:** the even pull of the ground has to come in through the mouths, and none may appear out of nothing. That gives one equation for its potential, `(r² f')' = 2 f` times the height, which `Wormhole.findGravity` solves. Of normal gravity, 91 % is left in the middle without a throat, 43 % if it is 3 m long, 20 % at 6 m, and 4 % at 12 m. It pulls on your center of mass.

## Things to see

- Through a mouth you see everything around the other one, including the whole sky, squeezed into a disc. Around it are thinner and thinner rings with more images of the same things.
- A longer throat makes the other side look smaller, and shows the bridge in the throat.
- In the throat, straight to the side leads around the sphere and back. So the bridge is above you as well, and exactly to the side you see your own head, smeared into a stripe.
- From between the mouths you can see along the bridge through mouth A, out of mouth B, and to mouth A again.

## What is real and what isn't

- Exact, up to rounding: where light goes, and how you move.
- The bridge and the people simply follow the curved space. Real ones would be bent and stretched, and space this curved would not be healthy.
- Gravity is exact for one wormhole in an even pull. What the two mouths do to each other is left out, as they are far enough apart. While your feet are on the bridge they stay on it, however weak the pull is, and your own up always follows the bridge. Outside, everything is a bit heavier than on Earth, so that jumps don't feel slow.
- The bridge is at a height where your eyes pass exactly through the middle of the throat. Only there is level also straight: with eyes 0.75 m higher, walking through tilted the view by 35 degrees in total, as if the bridge led over a hill. If you walk at its side, you still get turned a bit to the left or right. The bridge has to fit below that, which is why the throat can't be narrower than 2.2 m.
- Sunlight: the mouths cast real shadows, with the light that gets bent into them (`sunlight.js`). Sunlight that leaves through the other mouth is missing, and in the wormhole the sun simply shines as if space were flat.

## Checks

- `npm test` compares straight lines through the wormhole with an integral straight from the metric, checks that directions stay unmirrored and at right angles, and walks, jumps and flies through in many ways.
- `npm run check accuracy` compares the shader with `space.js`, which uses different equations.
- `npm run check bridge` compares where rays hit the bridge in the throat, also with `space.js`.
- `npm run check seams` walks through and looks for frames that suddenly change more than their neighbours.

## Next

- **A blog post,** which "What's this?" should then link to instead of the README.
- **Sharper images of small things.** The rings and the pattern in the throat are finer than a pixel, so they flicker while you move.
