# Pixel-art forest adventure

Build a third-person adventure game set in a forest. Let players explore woodland trails on foot, get into cars, and drive between landmarks.

- Use crisp pixel art throughout the world, characters, vehicles, and interface.
- Keep the third-person camera behind the player on foot and behind the car while driving. Make transitions smooth and keep the player visible through dense foliage.
- Include a rollercoaster picture showcase where players can browse and enlarge pictures of rollercoasters.

## Peer-to-peer multiplayer

Let friends explore the same forest and drive together, including when both players are behind carrier-grade NAT (CGNAT).

- Use a signaling server to exchange WebRTC session descriptions and ICE candidates.
- Use ICE with STUN to establish direct peer connections when possible. Provide a TURN relay fallback when NAT restrictions prevent a direct connection.
- Synchronize player movement, vehicle positions, and who is driving each car.
- Test both direct and relayed sessions, including a session with both players behind CGNAT.

## Rules
- Prioritize photorealastic graphics
- Smooth animations
- Good player experience
- Cute and pixel artistic graphics
- Multi-seat rollercoaster coaster and cars
