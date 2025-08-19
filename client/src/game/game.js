"use-strict"

import Phaser from "phaser";
import playerImage from "./../assets/player.png"
import outdoor from "./../assets/tilemaps/battle-royale1.json";
import outdoorImage from "./../assets/tilemaps/battle-royale.png";
import bulletImage from "./../assets/bullet.png";
import cursorImage from "./../assets/cursor.cur";
import bulletSound from "./../assets/sound/bulletSound.mp3";
import backgroundMusic1 from "./../assets/sound/backgroundMusic1.mp3";
import backgroundMusic2 from "./../assets/sound/backgroundMusic2.mp3";
import * as Colyseus from "colyseus.js";

var gameConfig = require('./../../config.json');

const endpoint = (window.location.hostname === "localhost") ? `ws://localhost:${gameConfig.serverDevPort}` : `${window.location.protocol.replace("http", "ws")}//${window.location.hostname}:${gameConfig.serverDevPort}`


/*for heroku remote deployment...to run it locally comment the code below and uncomment the code at the top
const endpoint = (window.location.protocol === "http:") ? `ws://${gameConfig.herokuRemoteUrl}` : `wss://${gameConfig.herokuRemoteUrl}`*/

var client = new Colyseus.Client(endpoint);

// Math questions and answers for revival system
const REVIVAL_QUESTIONS = [
    { question: "7 + 5", answer: 12 },
    { question: "16 - 9", answer: 7 },
    { question: "4 * 6", answer: 24 },
    { question: "18 / 3", answer: 6 },
    { question: "9 + 8", answer: 17 },
    { question: "14 - 5", answer: 9 },
    { question: "3 * 7", answer: 21 },
    { question: "20 / 5", answer: 4 },
    { question: "2 + 13", answer: 15 },
    { question: "15 - 7", answer: 8 },
    { question: "8 * 4", answer: 32 },
    { question: "12 / 2", answer: 6 },
    { question: "11 + 6", answer: 17 },
    { question: "19 - 11", answer: 8 },
    { question: "5 * 9", answer: 45 },
    { question: "24 / 6", answer: 4 },
    { question: "10 + 12", answer: 22 },
    { question: "18 - 8", answer: 9 },
    { question: "6 * 8", answer: 48 },
    { question: "21 / 7", answer: 3 },
    { question: "13 + 9", answer: 22 },
    { question: "25 - 12", answer: 13 },
    { question: "7 * 8", answer: 56 },
    { question: "36 / 9", answer: 4 },
    { question: "14 + 16", answer: 30 },
    { question: "22 - 8", answer: 14 },
    { question: "9 * 6", answer: 54 },
    { question: "42 / 7", answer: 6 }
];

export default class Game extends Phaser.Scene {
    constructor() {
        super("Game");

    }

    init() {
        this.room = null;
        this.roomJoined = false;
        this.cursors = null;
        this.players = {};
        this.player = null;
        this.bullets = {};
        this.score = 0;
        this.map;
        this.bulletSound = null;
        this.backgroundMusic = null;
        this.playerHealth = 100;
        this.maxHealth = 100;
        this.healthBar = null;
        this.healthText = null;
        this.isDead = false;

        // Revival system variables
        this.revivalUI = null;
        this.currentQuestionIndex = 0;
        this.revivalTimer = null;
        this.timeLeft = 10;
        this.revivalAttempted = false;
        this.revivalAttempts = 0;
        this.maxRevivalAttempts = 3;

        this.closingMessage = "You have been disconnected from the server";
    }

    preload() {
        this.load.audio('bulletSound', bulletSound);
        this.load.audio('backgroundMusic', [backgroundMusic1, backgroundMusic2]);
        this.load.image("tiles", outdoorImage);
        this.load.tilemapTiledJSON("map", outdoor);
        this.load.image('player', playerImage);
        this.load.image('bullet', bulletImage);
    }

    create() {

        this.backgroundMusic = this.sound.add('backgroundMusic');
        this.backgroundMusic.setLoop(true).play();

        this.bulletSound = this.sound.add('bulletSound');

        this.input.setDefaultCursor(`url('${cursorImage}'), crosshair`);
        this.map = this.make.tilemap({
            key: "map"
        });


        const tileset = this.map.addTilesetImage("battle-royale", "tiles");
        const floorLayer = this.map.createStaticLayer("floor", tileset, 0, 0);
        //const herbeLayer = this.map.createStaticLayer("herbe", tileset, 0, 0);
        this.map["blockLayer"] = this.map.createStaticLayer("block", tileset, 0, 0);
        //this.map["wallLayer"] = this.map.createStaticLayer("wall", tileset, 0, 0);
        this.map["blockLayer"].setCollisionByProperty({
            collide: true
        });


        this.cameras.main.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
        this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);

        this.connect();

        this.scoreText = this.add.text(16, 16, "numbers of kills : " + this.score, {
            font: "18px monospace",
            fill: "#FFFFFF",
            padding: {
                x: 20,
                y: 10
            },
        }).setScrollFactor(0).setDepth(10);

        // Create health bar
        this.createHealthBar();
        this.cursors = this.input.keyboard.createCursorKeys();
        
        // Add ESC key handler to close display messages
        this.input.keyboard.on('keydown-ESC', () => {
            console.log("ESC key pressed - closing display message");
            if (this.revivalUI) {
                console.log("Destroying revival UI via ESC key");
                this.destroyRevivalUI();
            } else {
                console.log("No revival UI to close");
            }
        });
        
        // Add test key for debugging revival system (press 'R' key)
        this.input.keyboard.on('keydown-R', () => {
            console.log("R key pressed - testing revival system");
            if (!this.revivalUI) {
                this.isDead = true;
                this.requestRevival();
            }
        });
        
        // Add test key for direct UI creation (press 'T' key)
        this.input.keyboard.on('keydown-T', () => {
            console.log("T key pressed - directly creating revival UI");
            this.isDead = true;
            this.revivalAttempts = 0;
            this.createRevivalUI();
        });
    }

    connect() {
        var self = this;
        this.room = client.join("outdoor", {});


        this.room.onJoin.add(() => {

            self.roomJoined = true;

            this.room.onStateChange.addOnce((state) => {
                // Loop over all the player data received
                for (let id in state.players) {
                    // If the player hasn't been created yet
                    if (self.players[id] == undefined && id != this.room.sessionId) { // Make sure you don't create yourself
                        let data = state.players[id];
                        // Only create visible players (not dead ones)
                        if (!data.isDead) {
                            self.addPlayer({
                                id: id,
                                x: data.x,
                                y: data.y,
                                rotation: data.rotation || 0
                            });
                            let player_sprite = self.players[id].sprite;
                            player_sprite.target_x = state.players[id].x; // Update target, not actual position, so we can interpolate
                            player_sprite.target_y = state.players[id].y;
                            player_sprite.target_rotation = (state.players[id].rotation || 0);
                        }
                    }

                }
            });

            this.room.state.players.onAdd = (player, sessionId) => {
                //to prevent the player from recieving a message when he is the new player added
                if (sessionId != this.room.sessionId) {
                    // If you want to track changes on a child object inside a map, this is a common pattern:
                    player.onChange = function (changes) {
                        // Only update position if the player is not dead
                        if (!player.isDead) {
                            changes.forEach(change => {
                                if (change.field == "rotation") {
                                    self.players[sessionId].sprite.target_rotation = change.value;
                                } else if (change.field == "x") {
                                    self.players[sessionId].sprite.target_x = change.value;
                                } else if (change.field == "y") {
                                    self.players[sessionId].sprite.target_y = change.value;
                                }
                            });
                        }
                    };

                }
            }

            this.room.state.bullets.onAdd = (bullet, sessionId) => {
                try {
                    self.bullets[bullet.index] = self.physics.add.sprite(bullet.x, bullet.y, 'bullet').setRotation(bullet.angle);

                    // If you want to track changes on a child object inside a map, this is a common pattern:
                    bullet.onChange = function (changes) {
                        if (self.bullets[bullet.index]) {
                            changes.forEach(change => {
                                if (change.field == "x") {
                                    self.bullets[bullet.index].x = change.value;
                                } else if (change.field == "y") {
                                    self.bullets[bullet.index].y = change.value;
                                }
                            });
                        }
                    };
                } catch (error) {
                    console.error(`Error creating bullet ${bullet.index}:`, error);
                }
            }

            this.room.state.bullets.onRemove = function (bullet, sessionId) {
                if (self.bullets[bullet.index]) {
                    self.removeBullet(bullet.index);
                }
            }



            this.room.state.players.onRemove = function (player, sessionId) {
                console.log(`Player ${sessionId} removed from game state (killed)`);
                // Remove the player sprite for all other players
                if (sessionId !== self.room.sessionId) {
                    // Another player was killed - remove their sprite
                    self.removePlayer(sessionId);
                } else {
                    // This player was killed - they should still be visible to themselves but not to others
                    console.log(`Local player ${sessionId} was killed but remains visible to themselves`);
                }
            }
        });

        this.room.onMessage.add((message) => {
            if (message.event == "start_position") {
                let spawnPoint = this.map.findObject("player", obj => obj.name === `player${message.position}`);
                let position = {
                    x: spawnPoint.x,
                    y: spawnPoint.y
                }
                this.room.send({
                    action: "initial_position",
                    data: position
                });
                self.addPlayer({
                    id: this.room.sessionId,
                    x: spawnPoint.x,
                    y: spawnPoint.y
                });
            } else if (message.event == "new_player") {
                // Handle both new players and revived players
                if (!message.isDead) {
                    let playerData = {
                        id: message.id,
                        rotation: message.rotation || 0
                    };

                    if (message.x !== undefined && message.y !== undefined) {
                        // This is a revived player with specific coordinates
                        playerData.x = message.x;
                        playerData.y = message.y;
                    } else {
                        // This is a new player joining, use spawn point
                        let spawnPoint = this.map.findObject("player", obj => obj.name === `player${message.position}`);
                        playerData.x = spawnPoint.x;
                        playerData.y = spawnPoint.y;
                    }

                    // Only add if the player doesn't already exist
                    if (!self.players[message.id]) {
                        let p = self.addPlayer(playerData);
                    }
                }
            } else if (message.event == "hit") {
                console.log(`Hit event received: punished_id=${message.punished_id}, punisher_id=${message.punisher_id}, remaining_health=${message.remaining_health}`);
                if (message.punisher_id == self.room.sessionId) {
                    // Don't increment score on hit - only on death
                    console.log(`Player ${self.room.sessionId} hit another player, but no score increase yet.`);
                } else if (message.punished_id == self.room.sessionId) {
                    console.log(`Player ${self.room.sessionId} was hit! Health before: ${self.playerHealth}, Health after: ${message.remaining_health}`);
                    // Update player health when hit
                    self.playerHealth = Math.max(0, message.remaining_health);
                    self.updateHealthBar();

                    // Check if player is dead
                    if (self.playerHealth <= 0 && !self.isDead) {
                        console.log(`Player ${self.room.sessionId} is now dead! Health: ${self.playerHealth}`);
                        self.isDead = true;
                        // Add visual indicator that player is dead
                        if (self.player && self.player.sprite) {
                            self.player.sprite.setTint(0x666666); // Gray tint for dead players
                        }
                        // Show revival UI for dead player
                        console.log("Calling requestRevival from hit event...");
                        console.log("Current state - isDead:", self.isDead, "revivalAttempts:", self.revivalAttempts, "revivalUI:", self.revivalUI);
                        self.requestRevival();
                    }
                }
            } else if (message.event == "death") {
                console.log(`Death event received: punished_id=${message.punished_id}, punisher_id=${message.punisher_id}`);
                if (message.punisher_id == self.room.sessionId) {
                    self.score += 1;
                    self.scoreText.setText("numbers of kills : " + self.score);
                } else if (message.punished_id == self.room.sessionId) {
                    console.log(`Player ${self.room.sessionId} died! But they can still move around.`);
                    self.isDead = true;
                    // Add visual indicator that player is dead
                    if (self.player && self.player.sprite) {
                        self.player.sprite.setTint(0x666666); // Gray tint for dead players
                    }
                    // Don't destroy the player sprite or close connection - let them move around
                    // Just prevent them from shooting
                    console.log(`Player ${self.room.sessionId} can still move around but cannot shoot bullets.`);

                    // Show revival UI for dead player
                    self.requestRevival();

                    // IMPORTANT: The server will remove this player from state.players,
                    // but we want to keep the local sprite visible to themselves
                    // The onRemove handler will handle this properly
                }
            } else if (message.event == "player_died") {
                console.log(`Player ${message.dead_player_id} died and is now invisible to living players`);
                // Make the dead player invisible to living players
                self.makePlayerInvisible(message.dead_player_id);
            } else if (message.event == "player_moved") {
                // Handle movement updates from other living players
                if (self.players[message.player_id] && self.players[message.player_id].sprite) {
                    self.players[message.player_id].sprite.target_x = message.x;
                    self.players[message.player_id].sprite.target_y = message.y;
                    self.players[message.player_id].sprite.target_rotation = message.rotation;
                }
            } else if (message.event == "revived") {
                // Handle player revival
                console.log(`Player ${self.room.sessionId} has been revived!`);
                self.isDead = false;
                self.playerHealth = 100;
                self.revivalAttempted = false;
                
                // Remove gray tint from player sprite
                if (self.player && self.player.sprite) {
                    self.player.sprite.clearTint();
                }
                
                // Update health bar
                self.updateHealthBar();
                
                // Move player to new spawn position
                if (self.player && self.player.sprite) {
                    self.player.sprite.x = message.x;
                    self.player.sprite.y = message.y;
                }
                
                // Destroy revival UI if it exists
                self.destroyRevivalUI();
                
                // Reset revival state and attempts
                self.revivalAttempted = false;
                self.revivalAttempts = 0;
                
            } else if (message.event == "player_revived") {
                // Handle other player revival
                console.log(`Player ${message.player_id} has been revived`);
                // You can add visual effects here if needed
            } else {
                console.log(`${message.event} is an unkown event`);
            }
        });

        this.room.onError.add(() => {
            alert(room.sessionId + " couldn't join " + room.name);
        });

    }

    update() {

        for (let id in this.players) {
            if (this.players[id] && this.players[id].sprite) {
                let p = this.players[id].sprite;
                p.x += ((p.target_x || p.x) - p.x) * 0.5;
                p.y += ((p.target_y || p.x) - p.y) * 0.5;
                // Intepolate angle while avoiding the positive/negative issue 
                let angle = p.target_rotation || p.rotation;
                let dir = (angle - p.rotation) / (Math.PI * 2);
                dir -= Math.round(dir);
                dir = dir * Math.PI * 2;
                p.rotation += dir;
            }
        }

        if (this.player && !this.isDead) {
            this.player.sprite.setVelocity(0);

            if (this.cursors.left.isDown) {
                this.rotatePlayer();
                this.player.sprite.setVelocityX(-300);
            } else if (this.cursors.right.isDown) {
                this.rotatePlayer();
                this.player.sprite.setVelocityX(300);
            }

            if (this.cursors.up.isDown) {
                this.rotatePlayer();
                this.player.sprite.setVelocityY(-300);
            } else if (this.cursors.down.isDown) {
                this.rotatePlayer();
                this.player.sprite.setVelocityY(300);
            }

            this.input.on('pointermove', function (pointer) {
                if (!this.isDead) {
                    this.rotatePlayer(pointer);
                }
            }, this);

            this.input.on('pointerdown', function (pointer) {
                if (!this.shot && !this.isDead) {
                    this.bulletSound.play();

                    let speed_x = Math.cos(this.player.sprite.rotation + Math.PI / 2) * 50;
                    let speed_y = Math.sin(this.player.sprite.rotation + Math.PI / 2) * 50;

                    // Tell the server we shot a bullet 
                    this.room.send({
                        action: "shoot_bullet",
                        data: {
                            x: this.player.sprite.x,
                            y: this.player.sprite.y,
                            angle: this.player.sprite.rotation,
                            speed_x: speed_x,
                            speed_y: speed_y
                        }
                    });

                    this.shot = true;
                } else if (this.isDead) {
                    console.log(`Player ${this.room.sessionId} tried to shoot but is dead!`);
                    // Don't set shot flag when dead
                }
            }, this);

            // Reset shot flag only if player is alive
            if (!this.isDead) {
                this.shot = false;
            }

            // Always send movement to server (for dead players to move locally)
            // Server will filter out dead player movements from other clients
            if (this.roomJoined) {
                this.room.send({
                    action: "move",
                    data: {
                        x: this.player.sprite.x,
                        y: this.player.sprite.y,
                        rotation: this.player.sprite.rotation
                    }
                });
            }
        }

    }

    addPlayer(data) {
        let id = data.id;
        let sprite = this.physics.add.sprite(data.x, data.y, "player").setSize(60, 80);

        if (id == this.room.sessionId) {
            this.player = {};
            this.player.sprite = sprite;
            this.player.sprite.setCollideWorldBounds(true);
            this.cameras.main.startFollow(this.player.sprite);
            this.physics.add.collider(this.player.sprite, this.map["blockLayer"]);

        } else {
            this.players[id] = {};
            this.players[id].sprite = sprite;
            this.players[id].sprite.setTint("0xff0000");
            this.players[id].sprite.setRotation(data.rotation);
        }
    }

    removePlayer(id) {
        if (id === this.room.sessionId) {
            // Local player - don't destroy, just mark dead
            console.log(`Local player ${id} removed from server state but sprite remains visible`);
            return;
        }

        // Only destroy sprite if it exists
        if (this.players[id] && this.players[id].sprite) {
            console.log(`Removing sprite for other player ${id}`);
            try {
                this.players[id].sprite.destroy();
            } catch (error) {
                console.warn(`Error destroying sprite for player ${id}:`, error);
            }
            delete this.players[id];
        } else {
            console.warn(`Tried to remove player ${id}, but they don't exist in client state`);
        }
    }

    makePlayerInvisible(id) {
        // Make a player invisible to living players (for dead players)
        if (this.players[id] && this.players[id].sprite) {
            console.log(`Making player ${id} invisible to living players`);
            this.players[id].sprite.setVisible(false);
        }
    }

    rotatePlayer(pointer = this.input.activePointer) {
        let player = this.player.sprite;
        let angle = Phaser.Math.Angle.Between(player.x, player.y, pointer.x + this.cameras.main.scrollX, pointer.y + this.cameras.main.scrollY)
        player.setRotation(angle + Math.PI / 2);
    }

    removeBullet(index) {
        if (this.bullets[index]) {
            this.bullets[index].destroy();
            delete this.bullets[index];
        }
    }

    createHealthBar() {

        // Create health bar background
        const healthBarBg = this.add.rectangle(16, 60, 200, 20, 0x000000)
            .setOrigin(0, 0)
            .setScrollFactor(0)
            .setDepth(10)
            .setAlpha(0.35); // 35% opacity


        // Create health bar fill
        this.healthBar = this.add.rectangle(18, 62, 196, 16, 0x00ff00)
            .setOrigin(0, 0)
            .setScrollFactor(0)
            .setDepth(11)
            .setAlpha(0.35); // 35% opacity

        // Create health text
        this.healthText = this.add.text(16, 85, `Health: ${this.playerHealth}/100`, {
            font: "16px monospace",
            fill: "#FFFFFF",
            padding: {
                x: 10,
                y: 5
            },
        }).setScrollFactor(0).setDepth(10);
    }

    updateHealthBar() {
        if (this.healthBar && this.healthText) {
            // Update health bar width based on current health (196 is max width)
            const healthPercent = Math.max(0, this.playerHealth / 100);
            this.healthBar.width = 196 * healthPercent;

            // Change color based on health level
            if (this.playerHealth > 60) {
                this.healthBar.setFillStyle(0x00ff00); // Green
            } else if (this.playerHealth > 30) {
                this.healthBar.setFillStyle(0xffff00); // Yellow
            } else {
                this.healthBar.setFillStyle(0xff0000); // Red
            }

            // Update health text
            if (this.isDead) {
                this.healthText.setText(`DEAD - Health: ${this.playerHealth}/100`);
                this.healthText.setFill("#FF0000"); // Red text for dead players
            } else {
                this.healthText.setText(`Health: ${this.playerHealth}/100`);
                this.healthText.setFill("#FFFFFF"); // White text for alive players
            }
        }
    }

    createRevivalUI() {
        console.log("Creating revival UI...");
        if (this.revivalUI) {
            this.destroyRevivalUI();
        }

        // Create revival UI container - center it on the camera
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;
        console.log("Camera center:", centerX, centerY);
        
        // Create UI container with absolute positioning to ensure visibility
        this.revivalUI = this.add.container(0, 0);
        this.revivalUI.setDepth(9999); // Very high depth to ensure it's on top
        this.revivalUI.setScrollFactor(0); // Don't scroll with camera

        // Create background panel
        const background = this.add.rectangle(centerX, centerY, 600, 400, 0x000000, 0.9);
        background.setStrokeStyle(4, 0xff0000);
        this.revivalUI.add(background);

        // Create title text
        const titleText = this.add.text(centerX, centerY - 150, "You have been Killed!", {
            font: "32px Arial",
            fill: "#FF0000",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(titleText);

        // Add interaction instruction
        const instructionText = this.add.text(centerX, centerY - 180, "Click the buttons below to continue or press ESC to close", {
            font: "18px Arial",
            fill: "#FFFF00",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(instructionText);

        // Create subtitle text with attempt counter
        const subtitleText = this.add.text(centerX, centerY - 100, `You can revive if you answer these questions within 10 seconds! (Attempt ${this.revivalAttempts}/${this.maxRevivalAttempts})`, {
            font: "22px Arial",
            fill: "#FFFFFF",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(subtitleText);

        // Add ESC key instruction
        const escInstruction = this.add.text(centerX, centerY + 120, "Press ESC to close this message", {
            font: "16px Arial",
            fill: "#FFFF00",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(escInstruction);

        // Create continue question text
        const continueText = this.add.text(centerX, centerY - 50, "Would you like to Continue the Game?", {
            font: "28px Arial",
            fill: "#FFFF00",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(continueText);

        // Create Yes button
        const yesButton = this.add.rectangle(centerX - 120, centerY + 50, 140, 60, 0x00FF00);
        const yesText = this.add.text(centerX - 120, centerY + 50, "YES", {
            font: "24px Arial",
            fill: "#000000",
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area and pointer events
        yesButton.setInteractive();
        
        // Add hover effects for better user feedback
        yesButton.on('pointerover', () => {
            yesButton.setFillStyle(0x00DD00); // Lighter green on hover
        });
        
        yesButton.on('pointerout', () => {
            yesButton.setFillStyle(0x00FF00); // Normal green
        });
        
        // Add click handler with proper scope binding
        yesButton.on('pointerdown', () => {
            console.log("YES button clicked!");
            console.log("Calling showMathQuestion...");
            console.log("Current context:", this);
            
            // Add visual feedback
            yesButton.setFillStyle(0x00AA00); // Darker green
            
            // Use arrow function to preserve 'this' context
            this.showMathQuestion();
        });
        
        this.revivalUI.add(yesButton);
        this.revivalUI.add(yesText);

        // Create No button
        const noButton = this.add.rectangle(centerX + 120, centerY + 50, 140, 60, 0xFF0000);
        const noText = this.add.text(centerX + 120, centerY + 50, "NO", {
            font: "24px Arial",
            fill: "#FFFFFF",
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area and pointer events
        noButton.setInteractive();
        
        // Add hover effects for better user feedback
        noButton.on('pointerover', () => {
            noButton.setFillStyle(0xFF3333); // Lighter red on hover
        });
        
        noButton.on('pointerout', () => {
            noButton.setFillStyle(0xFF0000); // Normal red
        });
        
        // Add click handler with proper scope binding
        noButton.on('pointerdown', () => {
            console.log("NO button clicked!");
            console.log("Calling giveUpRevival...");
            console.log("Current context:", this);
            
            // Add visual feedback
            noButton.setFillStyle(0xAA0000); // Darker red
            
            // Use arrow function to preserve 'this' context
            this.giveUpRevival();
        });
        
        this.revivalUI.add(noButton);
        this.revivalUI.add(noText);
        
        console.log("Revival UI created successfully with", this.revivalUI.list.length, "elements");
        
        // Remove debug alert to prevent interference
        // alert("Revival UI created! Check console for details.");
    }

    showMathQuestion() {
        // Select a random question for this revival attempt
        this.currentQuestionIndex = Math.floor(Math.random() * REVIVAL_QUESTIONS.length);

        // Destroy the current UI completely
        this.destroyRevivalUI();

        // Create new UI for the math question
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;
        
        // Create UI container with absolute positioning
        this.revivalUI = this.add.container(0, 0);
        this.revivalUI.setDepth(9999);
        this.revivalUI.setScrollFactor(0);

        // Create background panel
        const background = this.add.rectangle(centerX, centerY, 600, 400, 0x000000, 0.9);
        background.setStrokeStyle(4, 0xff0000);
        this.revivalUI.add(background);

        // Create title text
        const titleText = this.add.text(centerX, centerY - 150, "Answer this question to revive!", {
            font: "32px Arial",
            fill: "#00FF00",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(titleText);

        // Create question text with difficulty indicator
        const questionText = this.add.text(centerX, centerY - 100, REVIVAL_QUESTIONS[this.currentQuestionIndex].question, {
            font: "48px Arial",
            fill: "#00FF00",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(questionText);
        
        // Add difficulty indicator
        const difficultyText = this.add.text(centerX, centerY - 60, "Basic Math", {
            font: "18px Arial",
            fill: "#FFFF00",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(difficultyText);

        // Create answer input field with improved positioning
        const answerInput = document.createElement('input');
        answerInput.type = 'number';
        answerInput.style = `
            position: fixed;
            left: 50%;
            top: 50%;
            transform: translate(-50%, -50%);
            margin-top: -20px;
            width: 150px;
            height: 50px;
            font-size: 28px;
            text-align: center;
            border: 3px solid #00FF00;
            background: #000000;
            color: #FFFFFF;
            border-radius: 8px;
            padding: 5px;
            z-index: 10000;
            font-family: Arial, sans-serif;
        `;
        answerInput.placeholder = "Enter answer";
        document.body.appendChild(answerInput);
        
        // Add Enter key listener for easier submission
        answerInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.checkAnswer();
            }
        });
        
        // Add input validation to prevent non-numeric input
        answerInput.addEventListener('input', (e) => {
            const value = e.target.value;
            if (value && !/^\d+$/.test(value)) {
                e.target.value = value.replace(/\D/g, '');
            }
        });
        
        this.revivalUI.answerInput = answerInput;
        
        // Focus the input field for immediate typing
        answerInput.focus();

        // Create timer text with better positioning
        const timerText = this.add.text(centerX, centerY, `Time left: ${this.timeLeft}s`, {
            font: "28px Arial",
            fill: "#FFFF00",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(timerText);
        this.revivalUI.timerText = timerText; // Store reference for easier updates

        // Create Submit button with improved interaction
        const submitButton = this.add.rectangle(centerX - 120, centerY + 50, 140, 60, 0x00FF00);
        const submitText = this.add.text(centerX - 120, centerY + 50, "SUBMIT", {
            font: "24px Arial",
            fill: "#000000",
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area
        submitButton.setInteractive();
        
        // Add hover effects
        submitButton.on('pointerover', () => {
            submitButton.setFillStyle(0x00DD00); // Lighter green on hover
        });
        
        submitButton.on('pointerout', () => {
            submitButton.setFillStyle(0x00FF00); // Normal green
        });
        
        // Add click handler with proper scope binding
        submitButton.on('pointerdown', () => {
            console.log("Submit button clicked!");
            this.checkAnswer();
        });
        
        this.revivalUI.add(submitButton);
        this.revivalUI.add(submitText);

        // Create Give Up button with improved interaction
        const giveUpButton = this.add.rectangle(centerX + 120, centerY + 50, 140, 60, 0xFF0000);
        const giveUpText = this.add.text(centerX + 120, centerY + 50, "GIVE UP", {
            font: "24px Arial",
            fill: "#FFFFFF",
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area
        giveUpButton.setInteractive();
        
        // Add hover effects
        giveUpButton.on('pointerover', () => {
            giveUpButton.setFillStyle(0xFF3333); // Lighter red on hover
        });
        
        giveUpButton.on('pointerout', () => {
            giveUpButton.setFillStyle(0xFF0000); // Normal red
        });
        
        // Add click handler with proper scope binding
        giveUpButton.on('pointerdown', () => {
            console.log("Give Up button clicked!");
            this.giveUpRevival();
        });
        
        this.revivalUI.add(giveUpButton);
        this.revivalUI.add(giveUpText);

        // Add ESC key instruction
        const escInstruction = this.add.text(centerX, centerY + 120, "Press ESC to close this message", {
            font: "16px Arial",
            fill: "#FFFF00",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(escInstruction);

        // Start the revival timer
        this.startRevivalTimer();
    }

    startRevivalTimer() {
        this.timeLeft = 10;
        this.revivalTimer = this.time.addEvent({
            delay: 1000,
            callback: this.updateRevivalTimer,
            callbackScope: this,
            loop: true
        });
    }

    updateRevivalTimer() {
        this.timeLeft--;
        
        // Update timer text using stored reference for better reliability
        if (this.revivalUI && this.revivalUI.timerText) {
            this.revivalUI.timerText.setText(`Time left: ${this.timeLeft}s`);
        }

        if (this.timeLeft <= 0) {
            this.timeUp();
        }
    }

    checkAnswer() {
        if (!this.revivalUI || !this.revivalUI.answerInput) return;

        const userAnswer = parseInt(this.revivalUI.answerInput.value);
        const correctAnswer = REVIVAL_QUESTIONS[this.currentQuestionIndex].answer;

        if (userAnswer === correctAnswer) {
            this.correctAnswer();
        } else {
            this.wrongAnswer();
        }
    }

    correctAnswer() {
        // Stop the timer
        if (this.revivalTimer) {
            this.revivalTimer.destroy();
            this.revivalTimer = null;
        }

        // Show success message with better visual feedback
        this.showRevivalMessage("Correct! You are being revived...", 0x00FF00);
        
        // Add visual effect - flash the background green
        if (this.revivalUI && this.revivalUI.list) {
            const background = this.revivalUI.list.find(item => item.fill === 0x000000);
            if (background) {
                this.tweens.add({
                    targets: background,
                    fillAlpha: 0.3,
                    duration: 200,
                    yoyo: true,
                    repeat: 3
                });
            }
        }

        // Send revival request to server
        if (this.room && this.roomJoined) {
            this.room.send({
                action: "request_revival",
                data: {}
            });
        }

        // Clean up after a short delay
        this.time.delayedCall(2000, () => {
            this.destroyRevivalUI();
        });
    }

    wrongAnswer() {
        // Show wrong answer message
        this.showRevivalMessage("Wrong answer! Try again or give up.", 0xFFFF00);

        // Clear the input
        if (this.revivalUI && this.revivalUI.answerInput) {
            this.revivalUI.answerInput.value = "";
        }
        
        // Add visual feedback - shake the input field
        if (this.revivalUI && this.revivalUI.answerInput) {
            this.revivalUI.answerInput.style.borderColor = "#FF0000";
            this.revivalUI.answerInput.style.borderWidth = "4px";
            
            // Reset border after a short delay
            this.time.delayedCall(1000, () => {
                if (this.revivalUI && this.revivalUI.answerInput) {
                    this.revivalUI.answerInput.style.borderColor = "#00FF00";
                    this.revivalUI.answerInput.style.borderWidth = "3px";
                }
            });
        }
        
        // Focus back to input for retry
        if (this.revivalUI && this.revivalUI.answerInput) {
            this.revivalUI.answerInput.focus();
        }
    }

    timeUp() {
        // Stop the timer
        if (this.revivalTimer) {
            this.revivalTimer.destroy();
            this.revivalTimer = null;
        }

        // Show time up message
        this.showRevivalMessage("Time's up! You failed to revive.", 0xFF0000);

        // Clean up after a short delay
        this.time.delayedCall(2000, () => {
            this.destroyRevivalUI();
        });
    }

    giveUpRevival() {
        // Stop the timer
        if (this.revivalTimer) {
            this.revivalTimer.destroy();
            this.revivalTimer = null;
        }

        // Show give up message
        this.showRevivalMessage("You gave up. You will remain dead.", 0xFF0000);

        // Clean up after a short delay
        this.time.delayedCall(2000, () => {
            this.destroyRevivalUI();
        });
    }

    showRevivalMessage(message, color) {
        if (this.revivalUI && this.revivalUI.list) {
            const centerX = this.cameras.main.width / 2;
            const centerY = this.cameras.main.height / 2;
            const messageText = this.add.text(centerX, centerY + 100, message, {
                font: "24px Arial",
                fill: "#FFFFFF"
            }).setOrigin(0.5);
            this.revivalUI.add(messageText);
        }
    }

    destroyRevivalUI() {
        if (this.revivalUI) {
            // Remove the HTML input element
            if (this.revivalUI.answerInput) {
                document.body.removeChild(this.revivalUI.answerInput);
            }

            // Destroy all UI elements
            this.revivalUI.destroy();
            this.revivalUI = null;
        }

        // Stop the timer
        if (this.revivalTimer) {
            this.revivalTimer.destroy();
            this.revivalTimer = null;
        }
    }

    requestRevival() {
        console.log("Request revival called. isDead:", this.isDead, "revivalAttempts:", this.revivalAttempts, "revivalUI:", this.revivalUI);
        console.log("Camera dimensions:", this.cameras.main.width, "x", this.cameras.main.height);
        
        if (this.isDead && this.revivalAttempts < this.maxRevivalAttempts && !this.revivalUI) {
            console.log("Creating revival UI... Attempt:", this.revivalAttempts + 1);
            this.revivalAttempts++;
            this.createRevivalUI();
        } else if (this.revivalAttempts >= this.maxRevivalAttempts) {
            console.log("Maximum revival attempts reached");
            this.showFinalDeathMessage();
        } else {
            console.log("Revival UI not created. Conditions not met.");
            console.log("isDead:", this.isDead);
            console.log("revivalAttempts:", this.revivalAttempts, "maxRevivalAttempts:", this.maxRevivalAttempts);
            console.log("revivalUI exists:", !!this.revivalUI);
        }
    }

    showFinalDeathMessage() {
        // Create final death message UI
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;
        this.revivalUI = this.add.container(centerX, centerY);
        this.revivalUI.setDepth(1000);

        // Create background panel
        const background = this.add.rectangle(0, 0, 600, 400, 0x000000, 0.9);
        background.setStrokeStyle(4, 0x666666);
        this.revivalUI.add(background);

        // Create title text
        const titleText = this.add.text(0, -150, "Game Over", {
            font: "36px Arial",
            fill: "#666666",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(titleText);

        // Create message text
        const messageText = this.add.text(0, -100, "You have used all your revival attempts.", {
            font: "24px Arial",
            fill: "#FFFFFF",
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(messageText);

        const messageText2 = this.add.text(0, -60, "You will remain dead for the rest of the game.", {
            font: "20px Arial",
            fill: "#CCCCCC",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(messageText2);

        // Add ESC key instruction
        const escInstruction = this.add.text(0, -20, "Press ESC to close this message", {
            font: "16px Arial",
            fill: "#FFFF00",
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(escInstruction);

        // Create restart button with improved interaction
        const restartButton = this.add.rectangle(0, 50, 200, 60, 0x666666);
        const restartText = this.add.text(0, 50, "Rejoin Game", {
            font: "20px Arial",
            fill: "#FFFFFF",
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area
        restartButton.setInteractive();
        
        // Add hover effects
        restartButton.on('pointerover', () => {
            restartButton.setFillStyle(0x888888); // Lighter gray on hover
        });
        
        restartButton.on('pointerout', () => {
            restartButton.setFillStyle(0x666666); // Normal gray
        });
        
        // Add click handler with proper scope binding
        restartButton.on('pointerdown', () => {
            console.log("Restart button clicked!");
            this.rejoinGame();
        });
        
        this.revivalUI.add(restartButton);
        this.revivalUI.add(restartText);
    }

    rejoinGame() {
        // Reset revival state and allow another attempt
        this.revivalAttempts = 0;
        this.revivalAttempted = false;
        this.destroyRevivalUI();
        
        // You could also implement a proper rejoin mechanism here
        // For now, just reset the state
        console.log("Player chose to rejoin game");
    }

}
