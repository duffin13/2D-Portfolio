import { dialogueData, scaleFactor } from "./constants";
import { k } from "./kaboomCtx";
import { displayDialogue, setCamScale } from "./utils";
import { props } from "./props";

// Character sheet: 3 columns x 4 rows of 32x32 frames.
// Rows: 0 = down, 1 = left, 2 = right, 3 = up. Column 1 is the standing pose.
k.loadSprite("spritesheet", "./spritesheet.png", {
  sliceX: 3,
  sliceY: 4,
  anims: {
    "idle-down": 1,
    "walk-down": { from: 0, to: 2, loop: true, pingpong: true, speed: 8 },
    "idle-left": 4,
    "walk-left": { from: 3, to: 5, loop: true, pingpong: true, speed: 8 },
    "idle-right": 7,
    "walk-right": { from: 6, to: 8, loop: true, pingpong: true, speed: 8 },
    "idle-up": 10,
    "walk-up": { from: 9, to: 11, loop: true, pingpong: true, speed: 8 },
  },
});

k.loadSprite("map", "./map.png");
// Furniture is separate so the player can walk behind / in front of it.
for (const p of props) k.loadSprite(p.name, `./props/${p.name}.png`);

k.setBackground(k.Color.fromHex("#000000"));

k.scene("main", async () => {
  const mapData = await (await fetch("./map.json")).json();
  const layers = mapData.layers;

  const map = k.add([k.sprite("map"), k.pos(0), k.scale(scaleFactor)]);

  // Depth sorting: furniture is drawn by its bottom edge, the player by his feet.
  for (const p of props) {
    k.add([
      k.sprite(p.name),
      k.pos(p.x * scaleFactor, p.y * scaleFactor),
      k.scale(scaleFactor),
      k.z(p.sortY * scaleFactor),
    ]);
  }

  const player = k.make([
    k.sprite("spritesheet", { anim: "idle-down" }),
    k.area({
      shape: new k.Rect(k.vec2(0, 12), 16, 9),
    }),
    k.body(),
    k.anchor("center"),
    k.pos(),
    k.scale(scaleFactor),
    k.z(0),
    {
      speed: 250,
      direction: "down",
      isInDialogue: false,
    },
    "player",
  ]);

  for (const layer of layers) {
    if (layer.name === "boundaries") {
      for (const boundary of layer.objects) {
        map.add([
          k.area({
            shape: new k.Rect(k.vec2(0), boundary.width, boundary.height),
          }),
          k.body({ isStatic: true }),
          k.pos(boundary.x, boundary.y),
          boundary.name,
        ]);

        // Pulsing highlight on every object you can interact with.
        if (boundary.name && boundary.highlight) {
          const hl = boundary.highlight;
          k.add([
            k.pos(hl.x * scaleFactor, hl.y * scaleFactor),
            k.scale(scaleFactor),
            k.z(1000000),
            {
              draw() {
                const t = k.time();
                const a = 0.55 + 0.35 * Math.sin(t * 4);
                k.drawRect({
                  width: hl.width,
                  height: hl.height,
                  fill: false,
                  outline: { width: 1, color: k.rgb(255, 235, 90) },
                  opacity: a,
                });
                // bobbing arrow above the object
                const bob = Math.sin(t * 5) * 1.5;
                const cx = hl.width / 2;
                k.drawTriangle({
                  p1: k.vec2(cx - 3, -9 + bob),
                  p2: k.vec2(cx + 3, -9 + bob),
                  p3: k.vec2(cx, -4 + bob),
                  color: k.rgb(255, 235, 90),
                  opacity: a + 0.2,
                });
              },
            },
          ]);
        }

        if (boundary.name) {
          player.onCollide(boundary.name, () => {
            player.isInDialogue = true;
            displayDialogue(
              dialogueData[boundary.name],
              () => (player.isInDialogue = false)
            );
          });
        }
      }

      continue;
    }

    if (layer.name === "spawnpoints") {
      for (const entity of layer.objects) {
        if (entity.name === "player") {
          player.pos = k.vec2(
            (map.pos.x + entity.x) * scaleFactor,
            (map.pos.y + entity.y) * scaleFactor
          );
          k.add(player);
          continue;
        }
      }
    }
  }

  setCamScale(k);

  k.onResize(() => {
    setCamScale(k);
  });

  k.onUpdate(() => {
    player.z = player.pos.y + 44; // feet position
    k.camPos(player.worldPos().x, player.worldPos().y - 40);
  });

  k.onMouseDown((mouseBtn) => {
    if (mouseBtn !== "left" || player.isInDialogue) return;

    const worldMousePos = k.toWorld(k.mousePos());
    player.moveTo(worldMousePos, player.speed);

    const mouseAngle = player.pos.angle(worldMousePos);

    const lowerBound = 50;
    const upperBound = 125;

    if (
      mouseAngle > lowerBound &&
      mouseAngle < upperBound &&
      player.curAnim() !== "walk-up"
    ) {
      player.play("walk-up");
      player.direction = "up";
      return;
    }

    if (
      mouseAngle < -lowerBound &&
      mouseAngle > -upperBound &&
      player.curAnim() !== "walk-down"
    ) {
      player.play("walk-down");
      player.direction = "down";
      return;
    }

    if (Math.abs(mouseAngle) > upperBound) {
      if (player.curAnim() !== "walk-right") player.play("walk-right");
      player.direction = "right";
      return;
    }

    if (Math.abs(mouseAngle) < lowerBound) {
      if (player.curAnim() !== "walk-left") player.play("walk-left");
      player.direction = "left";
      return;
    }
  });

  function stopAnims() {
    if (player.direction === "down") {
      player.play("idle-down");
      return;
    }
    if (player.direction === "up") {
      player.play("idle-up");
      return;
    }

    player.play(`idle-${player.direction}`);
  }

  k.onMouseRelease(stopAnims);

  k.onKeyRelease(() => {
    stopAnims();
  });
  k.onKeyDown((key) => {
    const keyMap = [
      k.isKeyDown("right"),
      k.isKeyDown("left"),
      k.isKeyDown("up"),
      k.isKeyDown("down"),
    ];

    let nbOfKeyPressed = 0;
    for (const key of keyMap) {
      if (key) {
        nbOfKeyPressed++;
      }
    }

    if (nbOfKeyPressed > 1) return;

    if (player.isInDialogue) return;
    if (keyMap[0]) {
      if (player.curAnim() !== "walk-right") player.play("walk-right");
      player.direction = "right";
      player.move(player.speed, 0);
      return;
    }

    if (keyMap[1]) {
      if (player.curAnim() !== "walk-left") player.play("walk-left");
      player.direction = "left";
      player.move(-player.speed, 0);
      return;
    }

    if (keyMap[2]) {
      if (player.curAnim() !== "walk-up") player.play("walk-up");
      player.direction = "up";
      player.move(0, -player.speed);
      return;
    }

    if (keyMap[3]) {
      if (player.curAnim() !== "walk-down") player.play("walk-down");
      player.direction = "down";
      player.move(0, player.speed);
    }
  });
});

k.go("main");
