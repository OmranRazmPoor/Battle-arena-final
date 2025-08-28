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

/**
 * REVIVAL SYSTEM - Math Questions Database
 * 
 * This array contains math questions and their correct answers used in the revival system.
 * When a player dies, they can attempt to revive by answering one of these questions correctly
 * within a 10-second time limit. The questions cover basic arithmetic operations:
 * - Addition (+)
 * - Subtraction (-) 
 * - Multiplication (*)
 * - Division (/)
 * 
 * Each question object contains:
 * - question: The math problem as a string (e.g., "7 + 5")
 * - answer: The correct numerical answer (e.g., 12)
 * 
 * The system randomly selects one question per revival attempt to prevent memorization.
 */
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

/**
 * MAIN GAME SCENE CLASS
 * 
 * This is the primary game scene that handles all game logic including:
 * - Player movement and controls
 * - Health system and damage
 * - Revival system with math questions
 * - Multiplayer networking
 * - UI management
 * - Sound and music
 */
export default class Game extends Phaser.Scene {
    constructor() {
        super("Game");
    }

    /**
     * INITIALIZE GAME STATE AND VARIABLES
     * 
     * This method sets up all the initial variables and state for the game.
     * It initializes both core game mechanics and the revival system.
     */
    init() {
        // NETWORKING VARIABLES
        this.room = null;                    // Colyseus room instance for multiplayer
        this.roomJoined = false;             // Flag to track if player has joined the room
        
        // INPUT AND CONTROLS
        this.cursors = null;                 // Keyboard input handler
        
        // GAME OBJECTS
        this.players = {};                   // Dictionary of all players in the game
        this.player = null;                  // Current player's sprite object
        this.bullets = {};                   // Dictionary of all bullets in the game
        this.score = 0;                      // Player's current score
        this.map;                            // Tilemap for the game world
        
        // AUDIO
        this.bulletSound = null;             // Sound effect for shooting
        this.backgroundMusic = null;         // Background music player
        
        // HEALTH SYSTEM VARIABLES
        this.playerHealth = 100;             // Current player health (0-100)
        this.maxHealth = 100;                // Maximum possible health
        this.healthBar = null;               // Visual health bar UI element
        this.healthText = null;              // Health text display
        this.isDead = false;                 // Flag indicating if player is dead
        
        // REVIVAL SYSTEM VARIABLES
        this.revivalUI = null;               // UI container for revival interface
        this.currentQuestionIndex = 0;       // Index of the current math question
        this.revivalTimer = null;            // Timer for the 10-second revival countdown
        this.timeLeft = 10;                  // Seconds remaining in revival attempt
        this.revivalAttempted = false;       // Flag to prevent multiple revival attempts
        this.revivalAttempts = 0;            // Number of revival attempts used
        this.maxRevivalAttempts = 3;         // Maximum allowed revival attempts per game
        this.inputSetup = false;             // Flag to track if input handlers are set up
        
        // UI MESSAGES
        this.closingMessage = "You have been disconnected from the server";
    }

    /**
     * PRELOAD GAME ASSETS
     * 
     * This method loads all the necessary assets (images, sounds, maps) before the game starts.
     * Assets are loaded asynchronously and cached for use throughout the game.
     */
    preload() {
        // AUDIO ASSETS
        this.load.audio('bulletSound', bulletSound);                    // Sound effect for shooting
        this.load.audio('backgroundMusic', [backgroundMusic1, backgroundMusic2]); // Background music tracks
        
        // VISUAL ASSETS
        this.load.image("tiles", outdoorImage);                         // Tilemap texture for the game world
        this.load.tilemapTiledJSON("map", outdoor);                     // Tilemap layout data
        this.load.image('player', playerImage);                         // Player character sprite
        this.load.image('bullet', bulletImage);                         // Bullet projectile sprite
    }

    /**
     * CREATE GAME WORLD AND SETUP
     * 
     * This method initializes the game world, sets up the map, audio, UI elements,
     * input handlers, and establishes the multiplayer connection. It's called once
     * when the scene starts and sets up all the core game systems.
     */
    create() {
        // AUDIO SETUP
        this.backgroundMusic = this.sound.add('backgroundMusic');        // Initialize background music
        this.backgroundMusic.setLoop(true).play();                       // Start looping background music
        this.bulletSound = this.sound.add('bulletSound');                // Initialize bullet sound effect

        // CURSOR SETUP
        this.input.setDefaultCursor(`url('${cursorImage}'), crosshair`); // Set custom crosshair cursor

        // MAP AND WORLD SETUP
        this.map = this.make.tilemap({ key: "map" });                    // Create tilemap from loaded data
        
        // TILESET AND LAYERS
        const tileset = this.map.addTilesetImage("battle-royale", "tiles"); // Add tileset texture
        const floorLayer = this.map.createStaticLayer("floor", tileset, 0, 0); // Create floor layer
        this.map["blockLayer"] = this.map.createStaticLayer("block", tileset, 0, 0); // Create collision layer
        this.map["blockLayer"].setCollisionByProperty({ collide: true }); // Set collision properties

        // WORLD BOUNDS
        this.cameras.main.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels); // Set camera bounds
        this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels); // Set physics bounds

        // NETWORKING
        this.connect();                                                   // Connect to multiplayer server

        // UI ELEMENTS
        this.scoreText = this.add.text(16, 16, "numbers of kills : " + this.score, { // Create score display
            font: "18px monospace",
            fill: "#FFFFFF",
            padding: { x: 20, y: 10 },
        }).setScrollFactor(0).setDepth(10);

        this.createHealthBar();                                           // Create health bar UI
        this.cursors = this.input.keyboard.createCursorKeys();           // Setup keyboard input
        this.input.setTopOnly(true);                                     // Ensure UI receives clicks first

        // INPUT HANDLERS SETUP
        this.shot = false;                                               // Flag to prevent rapid-fire shooting
        
        // MOUSE MOVEMENT - Player rotation
        this.input.on('pointermove', function (pointer) {
            if (!this.isDead) {
                this.rotatePlayer(pointer);                              // Rotate player to face mouse cursor
            }
        }, this);

        // MOUSE CLICK - Shooting mechanism
        this.input.on('pointerdown', function (pointer) {
            if (!this.shot && !this.isDead) {
                this.bulletSound.play();                                 // Play shooting sound effect

                // Calculate bullet velocity based on player rotation
                let speed_x = Math.cos(this.player.sprite.rotation + Math.PI / 2) * 50;
                let speed_y = Math.sin(this.player.sprite.rotation + Math.PI / 2) * 50;

                // Send bullet data to server for multiplayer synchronization
                this.room.send({
                    action: "shoot_bullet",
                    data: {
                        x: this.player.sprite.x,                         // Bullet starting position X
                        y: this.player.sprite.y,                         // Bullet starting position Y
                        angle: this.player.sprite.rotation,              // Bullet direction angle
                        speed_x: speed_x,                                // Bullet horizontal velocity
                        speed_y: speed_y                                 // Bullet vertical velocity
                    }
                });

                this.shot = true;                                        // Prevent rapid-fire
            } else if (this.isDead) {
                console.log(`Player ${this.room.sessionId} tried to shoot but is dead!`);
            }
        }, this);

        // MOUSE RELEASE - Reset shooting flag
        this.input.on('pointerup', function () {
            this.shot = false;                                           // Allow shooting again on next click
        }, this);
        
        // KEYBOARD INPUT HANDLERS
        
        // ESC KEY - Close revival UI and return to game
        this.input.keyboard.on('keydown-ESC', () => {
            if (this.revivalUI) {
                this.destroyRevivalUI();                                 // Close revival interface
            }
        });
        
        // REVIVAL SYSTEM KEYBOARD SHORTCUTS
        // Y KEY - Accept revival challenge (shows math question)
        this.input.keyboard.on('keydown-Y', () => {
            if (this.revivalUI) {
                this.showMathQuestion();                                 // Display math question for revival
            }
        });
        
        // N KEY - Decline revival (player remains dead)
        this.input.keyboard.on('keydown-N', () => {
            if (this.revivalUI) {
                this.giveUpRevival();                                    // Give up revival attempt
            }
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

            // input handlers now registered once in create()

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

    /**
     * CREATE HEALTH BAR UI
     * 
     * This method creates the visual health bar interface that displays the player's
     * current health status. The health bar consists of three components:
     * 1. Background rectangle (black border)
     * 2. Fill rectangle (colored bar that shrinks with damage)
     * 3. Text display showing exact health values
     * 
     * The health bar is positioned in the top-left corner and stays fixed on screen
     * (doesn't scroll with the camera).
     */
    createHealthBar() {
        // HEALTH BAR BACKGROUND - Black border/frame
        const healthBarBg = this.add.rectangle(16, 60, 200, 20, 0x000000)
            .setOrigin(0, 0)                    // Anchor to top-left corner
            .setScrollFactor(0)                 // Don't move with camera
            .setDepth(10)                       // Render above game world
            .setAlpha(0.35);                    // Semi-transparent (35% opacity)

        // HEALTH BAR FILL - Green bar that represents current health
        this.healthBar = this.add.rectangle(18, 62, 196, 16, 0x00ff00)
            .setOrigin(0, 0)                    // Anchor to top-left corner
            .setScrollFactor(0)                 // Don't move with camera
            .setDepth(11)                       // Render above background
            .setAlpha(0.35);                    // Semi-transparent (35% opacity)

        // HEALTH TEXT DISPLAY - Shows exact health values
        this.healthText = this.add.text(16, 85, `Health: ${this.playerHealth}/100`, {
            font: "16px monospace",             // Monospace font for consistent spacing
            fill: "#FFFFFF",                    // White text color
            padding: { x: 10, y: 5 },           // Text padding for better readability
        }).setScrollFactor(0).setDepth(10);     // Fixed position, above game world
    }

    /**
     * UPDATE HEALTH BAR DISPLAY
     * 
     * This method updates the visual health bar to reflect the player's current health status.
     * It dynamically changes the health bar's width, color, and text based on:
     * - Current health percentage (bar width shrinks with damage)
     * - Health level thresholds (color changes: green > yellow > red)
     * - Player death status (special "DEAD" text and red color)
     * 
     * Called whenever the player takes damage or health changes.
     */
    updateHealthBar() {
        if (this.healthBar && this.healthText) {
            // UPDATE HEALTH BAR WIDTH - Shrink bar based on health percentage
            const healthPercent = Math.max(0, this.playerHealth / 100);  // Calculate health as percentage (0-1)
            this.healthBar.width = 196 * healthPercent;                   // Scale bar width (196px = 100% health)

            // UPDATE HEALTH BAR COLOR - Visual indicator of health status
            if (this.playerHealth > 60) {
                this.healthBar.setFillStyle(0x00ff00);                    // Green: Good health (>60%)
            } else if (this.playerHealth > 30) {
                this.healthBar.setFillStyle(0xffff00);                    // Yellow: Moderate health (31-60%)
            } else {
                this.healthBar.setFillStyle(0xff0000);                    // Red: Low health (≤30%)
            }

            // UPDATE HEALTH TEXT - Show current health values and death status
            if (this.isDead) {
                this.healthText.setText(`DEAD - Health: ${this.playerHealth}/100`); // Special text for dead players
                this.healthText.setFill("#FF0000");                       // Red text color for dead status
            } else {
                this.healthText.setText(`Health: ${this.playerHealth}/100`);        // Normal health display
                this.healthText.setFill("#FFFFFF");                       // White text for alive players
            }
        }
    }

    /**
     * CREATE REVIVAL UI DIALOGUE
     * 
     * This method creates the death/revival interface that appears when a player dies.
     * The UI provides the player with options to either attempt revival (by answering
     * a math question) or accept death. The interface is keyboard-controlled with
     * Y/N/ESC keys for navigation.
     * 
     * UI Components:
     * - Death notification title
     * - Revival attempt counter
     * - Instructions for keyboard controls
     * - Background panel with red border
     */
    createRevivalUI() {
        // Clean up any existing revival UI
        if (this.revivalUI) {
            this.destroyRevivalUI();
        }

        // Switch to UI cursor for better user experience
        this.setUICursor();

        // Calculate center position for UI elements
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;
        
        // Create UI container with high priority rendering
        this.revivalUI = this.add.container(0, 0);
        this.revivalUI.setDepth(9999);                                    // Ensure UI appears above everything
        this.revivalUI.setScrollFactor(0);                                // Keep UI fixed on screen

        // BACKGROUND PANEL - Semi-transparent black with red border
        const background = this.add.rectangle(centerX, centerY, 600, 400, 0x000000, 0.9);
        background.setStrokeStyle(4, 0xff0000);                          // Red border for emphasis
        this.revivalUI.add(background);

        // TITLE TEXT - Death notification
        const titleText = this.add.text(centerX, centerY - 150, "You have been Killed!", {
            font: "32px Arial",
            fill: "#FF0000",                                              // Red text for death notification
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(titleText);

        // SUBTITLE TEXT - Revival attempt counter and instructions
        const subtitleText = this.add.text(centerX, centerY - 100, `You can revive if you answer these questions within 10 seconds! (Attempt ${this.revivalAttempts}/${this.maxRevivalAttempts})`, {
            font: "22px Arial",
            fill: "#FFFFFF",                                              // White text for instructions
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(subtitleText);

        // MAIN QUESTION TEXT - Revival prompt
        const continueText = this.add.text(centerX, centerY - 50, "Would you like to Continue the Game?", {
            font: "28px Arial",
            fill: "#FFFF00",                                              // Yellow text for main question
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(continueText);

        // KEYBOARD INSTRUCTIONS - User control guide
        const keyInstruction = this.add.text(centerX, centerY + 120, "Press Y for YES, N for NO, or ESC to close", {
            font: "16px Arial",
            fill: "#FFFF00",                                              // Yellow text for instructions
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(keyInstruction);

        // Setup input system for keyboard shortcuts
        this.input.refresh();                                             // Ensure input system recognizes new elements
        
        // KEYBOARD SHORTCUTS - Y key for YES (start revival challenge)
        this.input.keyboard.on('keydown-Y', () => {
            if (this.revivalUI) {
                this.showMathQuestion();                                  // Display math question interface
            }
        });
        
        // KEYBOARD SHORTCUTS - N key for NO (give up revival)
        this.input.keyboard.on('keydown-N', () => {
            if (this.revivalUI) {
                this.giveUpRevival();                                     // Accept death, close UI
            }
        });
    }

    /**
     * SHOW MATH QUESTION INTERFACE
     * 
     * This method creates the math question interface for the revival challenge.
     * When a player chooses to attempt revival, they must answer a randomly selected
     * math question within 10 seconds. The interface includes:
     * - Question display
     * - Answer input field
     * - Countdown timer
     * - Submit and give up buttons
     * 
     * The player can submit their answer by typing and pressing Enter, or use
     * the Submit button. If they answer correctly within the time limit, they revive.
     */
    showMathQuestion() {
        // Select a random question from the database for this revival attempt
        this.currentQuestionIndex = Math.floor(Math.random() * REVIVAL_QUESTIONS.length);

        // Clean up the previous revival UI
        this.destroyRevivalUI();

        // Switch to UI cursor for better user experience
        this.setUICursor();

        // Calculate center position for UI elements
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;
        
        // Create UI container with high priority rendering
        this.revivalUI = this.add.container(0, 0);
        this.revivalUI.setDepth(9999);                                    // Ensure UI appears above everything
        this.revivalUI.setScrollFactor(0);                                // Keep UI fixed on screen

        // BACKGROUND PANEL - Semi-transparent black with red border
        const background = this.add.rectangle(centerX, centerY, 600, 400, 0x000000, 0.9);
        background.setStrokeStyle(4, 0xff0000);                          // Red border for emphasis
        this.revivalUI.add(background);

        // TITLE TEXT - Revival challenge prompt
        const titleText = this.add.text(centerX, centerY - 150, "Answer this question to revive!", {
            font: "32px Arial",
            fill: "#00FF00",                                              // Green text for positive action
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(titleText);

        // QUESTION TEXT - Display the actual math problem
        const questionText = this.add.text(centerX, centerY - 100, REVIVAL_QUESTIONS[this.currentQuestionIndex].question, {
            font: "48px Arial",                                           // Large font for easy reading
            fill: "#00FF00",                                              // Green text for the question
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(questionText);
        
        // DIFFICULTY INDICATOR - Shows question category
        const difficultyText = this.add.text(centerX, centerY - 60, "Basic Math", {
            font: "18px Arial",
            fill: "#FFFF00",                                              // Yellow text for category
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(difficultyText);

        // ANSWER INPUT FIELD - HTML input for numeric answer entry
        const answerInput = document.createElement('input');
        answerInput.type = 'number';                                       // Restrict to numeric input
        answerInput.style = `
            position: fixed;                                               // Fixed position on screen
            left: 50%;                                                     // Center horizontally
            top: 50%;                                                      // Center vertically
            transform: translate(-50%, -50%);                              // Perfect centering
            margin-top: -20px;                                             // Slight upward adjustment
            width: 150px;                                                  // Input field width
            height: 50px;                                                  // Input field height
            font-size: 28px;                                               // Large, readable font
            text-align: center;                                            // Center text in input
            border: 3px solid #00FF00;                                     // Green border matching theme
            background: #000000;                                           // Black background
            color: #FFFFFF;                                                // White text
            border-radius: 8px;                                            // Rounded corners
            padding: 5px;                                                  // Internal spacing
            z-index: 10000;                                                // Ensure it's on top
            font-family: Arial, sans-serif;                                // Consistent font
        `;
        answerInput.placeholder = "Enter answer";                          // Placeholder text
        document.body.appendChild(answerInput);                            // Add to DOM
        
        // ENTER KEY LISTENER - Allow submission with Enter key
        answerInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.checkAnswer();                                        // Submit answer when Enter is pressed
            }
        });
        
        // INPUT VALIDATION - Prevent non-numeric characters
        answerInput.addEventListener('input', (e) => {
            const value = e.target.value;
            if (value && !/^\d+$/.test(value)) {                          // Check if input contains non-digits
                e.target.value = value.replace(/\D/g, '');                // Remove all non-digit characters
            }
        });
        
        this.revivalUI.answerInput = answerInput;                         // Store reference for later access
        
        // AUTO-FOCUS - Immediately focus input for quick typing
        answerInput.focus();

        // TIMER DISPLAY - Show countdown timer
        const timerText = this.add.text(centerX, centerY, `Time left: ${this.timeLeft}s`, {
            font: "28px Arial",                                            // Large, readable font
            fill: "#FFFF00",                                               // Yellow text for urgency
            fontStyle: "bold"
        }).setOrigin(0.5);
        this.revivalUI.add(timerText);
        this.revivalUI.timerText = timerText;                             // Store reference for timer updates

        // SUBMIT BUTTON - Green button to submit answer
        const submitButton = this.add.rectangle(centerX - 120, centerY + 50, 140, 60, 0x00FF00);
        const submitText = this.add.text(centerX - 120, centerY + 50, "SUBMIT", {
            font: "24px Arial",
            fill: "#000000",                                               // Black text on green background
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area
        this.updateCursorForElement(submitButton, true);
        
        // HOVER EFFECTS - Visual feedback for submit button
        submitButton.on('pointerover', () => {
            submitButton.setFillStyle(0x00DD00);                          // Lighter green on hover
        });
        
        submitButton.on('pointerout', () => {
            submitButton.setFillStyle(0x00FF00);                          // Normal green
        });
        
        // CLICK HANDLER - Submit answer when button is clicked
        submitButton.on('pointerdown', () => {
            this.checkAnswer();                                           // Validate and process answer
        });
        
        this.revivalUI.add(submitButton);
        this.revivalUI.add(submitText);

        // GIVE UP BUTTON - Red button to abandon revival attempt
        const giveUpButton = this.add.rectangle(centerX + 120, centerY + 50, 140, 60, 0xFF0000);
        const giveUpText = this.add.text(centerX + 120, centerY + 50, "GIVE UP", {
            font: "24px Arial",
            fill: "#FFFFFF",                                               // White text on red background
            fontStyle: "bold"
        }).setOrigin(0.5);
        
        // Make button interactive with proper hit area
        this.updateCursorForElement(giveUpButton, true);
        
        // HOVER EFFECTS - Visual feedback for give up button
        giveUpButton.on('pointerover', () => {
            giveUpButton.setFillStyle(0xFF3333);                          // Lighter red on hover
        });
        
        giveUpButton.on('pointerout', () => {
            giveUpButton.setFillStyle(0xFF0000);                          // Normal red
        });
        
        // CLICK HANDLER - Give up revival when button is clicked
        giveUpButton.on('pointerdown', () => {
            this.giveUpRevival();                                         // Abandon revival attempt
        });
        
        this.revivalUI.add(giveUpButton);
        this.revivalUI.add(giveUpText);

        // ESC KEY INSTRUCTION - User control guide
        const escInstruction = this.add.text(centerX, centerY + 120, "Press ESC to close this message", {
            font: "16px Arial",
            fill: "#FFFF00",                                               // Yellow text for instructions
            fontStyle: "italic"
        }).setOrigin(0.5);
        this.revivalUI.add(escInstruction);

        // START REVIVAL TIMER - Begin 10-second countdown
        this.startRevivalTimer();
    }

    /**
     * START REVIVAL TIMER
     * 
     * This method initializes the 10-second countdown timer for the revival challenge.
     * The timer counts down every second and updates the display. If the timer reaches
     * zero, the player fails the revival attempt.
     */
    startRevivalTimer() {
        this.timeLeft = 10;                                               // Set initial time to 10 seconds
        this.revivalTimer = this.time.addEvent({                          // Create Phaser timer event
            delay: 1000,                                                  // Update every 1000ms (1 second)
            callback: this.updateRevivalTimer,                            // Function to call each second
            callbackScope: this,                                          // Maintain 'this' context
            loop: true                                                    // Repeat until stopped
        });
    }

    /**
     * UPDATE REVIVAL TIMER
     * 
     * This method is called every second by the timer to update the countdown display
     * and check if time has run out. When the timer reaches zero, the player fails
     * the revival attempt.
     */
    updateRevivalTimer() {
        this.timeLeft--;                                                  // Decrease time by 1 second
        
        // Update timer display text
        if (this.revivalUI && this.revivalUI.timerText) {
            this.revivalUI.timerText.setText(`Time left: ${this.timeLeft}s`); // Update timer text
        }

        // Check if time has run out
        if (this.timeLeft <= 0) {
            this.timeUp();                                                // Handle time expiration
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

        // Remove keyboard event listeners
        this.input.keyboard.off('keydown-Y');
        this.input.keyboard.off('keydown-N');

        // Restore game cursor when UI is destroyed
        if (this.uiActive) {
            this.setGameCursor();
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
        // Switch to UI cursor for final death message
        this.setUICursor();
        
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
        this.updateCursorForElement(restartButton, true);
        
        // Add hover effects
        restartButton.on('pointerover', () => {
            restartButton.setFillStyle(0x888888); // Lighter gray on hover
        });
        
        restartButton.on('pointerout', () => {
            restartButton.setFillStyle(0x666666); // Normal gray
        });
        
        // Add click handler with proper scope binding
        restartButton.on('pointerdown', () => {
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
    }

    // Cursor Management Methods
    setUICursor() {
        // Switch to pointer cursor for UI interactions
        this.input.setDefaultCursor('pointer');
        this.uiActive = true;
    }

    setGameCursor() {
        // Switch back to game crosshair cursor
        this.input.setDefaultCursor(`url('${cursorImage}'), crosshair`);
        this.uiActive = false;
    }

    updateCursorForElement(element, useHandCursor = true) {
        // Ensure a proper hit area is set for the element with explicit dimensions
        element.setInteractive(new Phaser.Geom.Rectangle(0, 0, element.width || 140, element.height || 60), Phaser.Geom.Rectangle.Contains);
        
        // Set cursor style for the element
        if (useHandCursor) {
            element.input.cursor = 'pointer';
        }
    }

}
