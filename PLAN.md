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
- **Gravity:** the even pull of the ground has to come in through the mouths, and none may appear out of nothing. That gives one equation for its potential, `(r² f')' = 2 f` times the height, which `Wormhole.findGravity` solves. With the default radius and width, 91 % of normal gravity is left in the middle without a throat, 43 % if it is 3 m long, 20 % at 6 m, and 4 % at 12 m. It pulls on your center of mass, 75 cm below your eyes.
- **Going in circles:** light that goes almost straight to the side in the throat circles around many times. After one full turn that meets nothing, `emptyTurns` skips all the turns that are the same, up to the next post, person or end of the throat. Otherwise a long throat would need thousands of steps.

## Things to see

- Through a mouth you see everything around the other one, including the whole sky, squeezed into a disc. Around it are thinner and thinner rings with more images of the same things.
- A longer throat makes the other side look smaller, and shows the bridge in the throat.
- In the throat, straight to the side leads around the sphere and back. So the bridge is above you as well, and exactly to the side you see your own head, smeared into a stripe.
- Jump in the middle of a throat of about 7 m or more, and you go over the top of the sphere and land on the other bridge, the one above you. It leads out at the far sides of the mouths.
- From between the mouths you can see along the bridge through mouth A, out of mouth B, and to mouth A again.

## What is real and what isn't

- Exact, up to rounding: where light goes, and what straight ahead means for you.
- The bridge and the people simply follow the curved space. Real ones would be bent and stretched, and space this curved would not be healthy.
- Gravity is exact for one wormhole in an even pull, if the matter that holds it open doesn't react to that pull or add any of its own. What the two mouths do to each other is left out, as they are far enough apart. It is as strong as on Earth, and jumps are 66 cm high, which takes some training.
- While your feet are on the bridge they stay on it, however weak the pull is. In the air you slowly turn upright and can steer a little, which real people can't. With "Gravity gets weaker inside" switched off, the pull is made up, and so is a push that gets you out if you fall off the bridge in the throat.
- The bridge is at a height where your eyes pass exactly through the middle of the throat. Only there is level also straight: with eyes 0.75 m higher, walking through tilted the view by 35 degrees in total, as if the bridge led over a hill. If you walk at its side, you still get turned a bit to the left or right. The bridge has to fit below that, which is why the throat can't be narrower than 2.2 m.
- Air makes things fade with the whole distance that their light has travelled, also in the wormhole.
- Sunlight: the mouths cast real shadows, with the light that gets bent into them (`sunlight.js`). Two things are missing. In the wormhole the sun simply shines as if space were flat, so the bridge gets about twice as much direct sun there as it should, and three times as much in a 12 m long throat. Shadows of the railing and of people end at its edge. And sunlight that leaves through the other mouth should make a bright patch on the ground, with about 70 % of normal sunlight over 1 m².

## Checks

- `npm test` compares straight lines through the wormhole with an integral straight from the metric, checks that directions stay unmirrored and at right angles, and walks, jumps and flies through in many ways.
- `npm run check accuracy` compares the shader with `space.js`, which uses different equations.
- `npm run check bridge` compares where rays hit the bridge in the throat, also with `space.js`.
- `npm run check seams` walks through and looks for frames that suddenly change more than their neighbours.

## Next

- **A blog post,** which "What's this?" should then link to instead of the README.
- **Sunlight through the wormhole,** see above.
- **Sharper images of small things.** The rings and the pattern in the throat are finer than a pixel, so they flicker while you move.
