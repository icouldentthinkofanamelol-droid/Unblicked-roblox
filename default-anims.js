// Default movement animations for every avatar (idle, walk, jump/fall, climb),
// built from the player's own exported Roblox rig poses. Runs at render time so
// it overrides the game's old placeholder sway, but a game's own Complex-mode
// AnimHandler animations (set via creator.js) still take priority over this when present.
(() => {
  const D = Math.PI / 180;
  function idlePose() { return { rightArm:0, leftArm:0, rightLeg:0, leftLeg:0 }; }
  function walkPose(phase) {
    const s = Math.sin(phase);
    return { rightLeg:36 * s, leftLeg:-36 * s, rightArm:-35 * s, leftArm:35 * s };
  }
  function jumpPose() { return { rightLeg:-0.8, leftLeg:0.8, rightArm:0.8, leftArm:-0.8 }; }
  function climbPose(phase) {
    const k = (Math.sin(phase) + 1) / 2;   // 0..1, which hand is reaching up
    return { rightArm:-20 + 199 * k, leftArm:179 - 199 * k, rightLeg:-10 + 20 * k, leftLeg:10 - 20 * k };
  }
  function poseOf(moving, grounded, swimming, climbing, phase) {
    if (climbing) return climbPose(phase);
    if (!grounded && !swimming) return jumpPose();
    if (moving) return walkPose(phase);
    return idlePose();
  }
  function apply(parts, pose) {
    if (!parts) return;
    parts.rightArm.rotation.x = pose.rightArm * D; parts.leftArm.rotation.x = pose.leftArm * D;
    parts.rightLeg.rotation.x = pose.rightLeg * D; parts.leftLeg.rotation.x = pose.leftLeg * D;
  }

  const draw = renderer.render.bind(renderer);
  renderer.render = (s, c) => {
    if (s === scene && state.activeGame) {
      const moving = (player.grounded || player.fly) && Math.hypot(player.vel.x, player.vel.z) > 1.5;
      apply(localAvatar.userData.parts, poseOf(moving, player.grounded || player.fly, player.swim, player.climbing, player.walkCycle || 0));
      remotePlayers.forEach(rp => {
        if (rp.game !== state.activeGame || !rp.root.visible) return;
        apply(rp.root.userData.parts, poseOf((rp.speed || 0) > 1, Math.abs(rp.vy || 0) < 4, false, false, rp.cycle || 0));
      });
    }
    draw(s, c);
  };
})();
