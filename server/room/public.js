const colyseus = require('colyseus')
const schema = require('@colyseus/schema');
const Schema = schema.Schema;
const MapSchema = schema.MapSchema;
//const ArraySchema = schema.ArraySchema;
const type = schema.type;

class Player extends Schema { }
type("number")(Player.prototype, "x");
type("number")(Player.prototype, "y");
type("number")(Player.prototype, "rotation");
type("number")(Player.prototype, "health");
type("boolean")(Player.prototype, "isDead");

class Bullet extends Schema { }
type("number")(Bullet.prototype, "x");
type("number")(Bullet.prototype, "y");
type("number")(Bullet.prototype, "angle");
type("number")(Bullet.prototype, "speed_x");
type("number")(Bullet.prototype, "speed_y");
type("number")(Bullet.prototype, "index");
type("string")(Bullet.prototype, "owner_id");



class State extends Schema {
    constructor() {
        super();

        this.players = new MapSchema();
        this.bullets = new MapSchema();
        this.nextPosition = 0;
        this.bullet_index = 0;
    }

    getNextPosition() {
        let position = (this.nextPosition % 4) + 1;
        ++this.nextPosition;
        return position;
    }

    createBullet(id, data) {
        let bullet = new Bullet();
        bullet.index = this.bullet_index;
        bullet.x = data.x;
        bullet.y = data.y;
        bullet.angle = data.angle;
        bullet.speed_x = data.speed_x;
        bullet.speed_y = data.speed_y;
        bullet.distanceTravelled = 0;
        bullet.owner_id = id;
        this.bullets[this.bullet_index++] = bullet;
    }

    moveBullet(index) {
        let old_x = this.bullets[index].x;
        let old_y = this.bullets[index].y;

        this.bullets[index].x -= this.bullets[index].speed_x;
        this.bullets[index].y -= this.bullets[index].speed_y;

        let dx = this.bullets[index].x - old_x;
        let dy = this.bullets[index].y - old_y;

        this.bullets[index].distanceTravelled += Math.sqrt(dx * dx + dy * dy);
    }

    removeBullet(index) {
        delete this.bullets[index];
    }



    createPlayer(id) {
        this.players[id] = new Player();
        this.players[id].health = 100; // Set initial health to 100
        this.players[id].isDead = false;
    }

    getPlayer(id) {
        return this.players[id];
    }

    newPlayer(id) {
        return this.players[id];
    }

    removePlayer(id) {
        delete this.players[id];
    }

    setPlayerPosition(id, position) {
        this.players[id].x = position.x;
        this.players[id].y = position.y;
    }

    movePlayer(id, movement) {
        let player = this.players[id];
        player.x = movement.x;
        player.y = movement.y;
        player.rotation = movement.rotation
    }

}
type({
    map: Player
})(State.prototype, "players");
type({
    map: Bullet
})(State.prototype, "bullets");

exports.outdoor = class extends colyseus.Room {

    onInit() {
        this.setState(new State());
        this.clock.setInterval(this.ServerGameLoop.bind(this), 16);
    }

    onJoin(client, options) {
        let nextPosition = this.state.getNextPosition();
        this.state.createPlayer(client.sessionId);
        this.send(client, {
            event: "start_position",
            position: nextPosition
        });

        this.broadcast({
            event: "new_player",
            position: nextPosition,
            id: client.sessionId,
            isDead: false
        }, {
            except: client
        });

    }

    onMessage(client, message) {
        switch (message.action) {

            case "initial_position":
                if (this.state.getPlayer(client.sessionId) == undefined) return; // Happens if the server restarts and a client is still connected
                this.state.setPlayerPosition(client.sessionId, message.data);
                break;

            case "move":
                if (this.state.getPlayer(client.sessionId) == undefined) return;
                this.state.movePlayer(client.sessionId, message.data);
                
                // Only broadcast movement to other living players
                if (!this.state.getPlayer(client.sessionId).isDead) {
                    this.broadcast({
                        event: "player_moved",
                        player_id: client.sessionId,
                        x: message.data.x,
                        y: message.data.y,
                        rotation: message.data.rotation
                    }, {
                        except: client
                    });
                }
                break;

            case "shoot_bullet":
                if (this.state.getPlayer(client.sessionId) == undefined) return;
                if (Math.abs(message.data.speed_x) <= 100 && Math.abs(message.data.speed_y) <= 100) {
                    this.state.createBullet(client.sessionId, message.data);
                }
                break;

            case "request_revival":
                if (this.state.getPlayer(client.sessionId) == undefined) return;
                this.handleRevival(client);
                break;

            default:
                break;
        }
    }
    onLeave(client, consented) {
        this.state.removePlayer(client.sessionId);
    }

    handleRevival(client) {
        const player = this.state.getPlayer(client.sessionId);
        if (!player || !player.isDead) return;

        // Revive the player
        player.isDead = false;
        player.health = 100; // Restore full health

        // Find a random spawn point
        const spawnPoints = [
            { x: 100, y: 100 },
            { x: 300, y: 200 },
            { x: 500, y: 300 },
            { x: 700, y: 400 },
            { x: 900, y: 500 },
            { x: 1100, y: 600 },
            { x: 1300, y: 700 },
            { x: 1500, y: 800 },
            { x: 1700, y: 900 },
            { x: 1900, y: 1000 },
            { x: 2100, y: 1100 },
            { x: 2300, y: 1200 },
            { x: 2500, y: 1300 },
            { x: 2700, y: 1400 },
            { x: 2900, y: 1500 }
        ];

        // Pick a random spawn point
        const randomSpawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
        player.x = randomSpawn.x;
        player.y = randomSpawn.y;

        // Send revival confirmation to the client
        this.send(client, {
            event: "revived",
            x: player.x,
            y: player.y
        });

        // Broadcast to other players that this player is alive again
        this.broadcast({
            event: "player_revived",
            player_id: client.sessionId,
            x: player.x,
            y: player.y
        }, {
            except: client
        });

        // Also broadcast the revived player to all other clients so they become visible again
        this.broadcast({
            event: "new_player",
            position: 0, // Use 0 as default position for revived players
            id: client.sessionId,
            isDead: false,
            x: player.x,
            y: player.y,
            rotation: player.rotation || 0
        }, {
            except: client
        });

        console.log(`Player ${client.sessionId} has been revived at position (${player.x}, ${player.y})`);
    }

    onDispose() { }

    // Update the bullets 60 times per frame and send updates 
    ServerGameLoop() {

        // Create a copy of bullet indices to avoid modification during iteration
        const bulletIndices = Object.keys(this.state.bullets);
        
        for (let i of bulletIndices) {
            // Skip if bullet was already removed
            if (!this.state.bullets[i]) continue;
            
            this.state.moveBullet(i);
            //remove the bullet if it goes too far
            if (this.state.bullets[i].x < -10 || this.state.bullets[i].x > 3200 || this.state.bullets[i].y < -10 || this.state.bullets[i].y > 3200 || this.state.bullets[i].distanceTravelled >= 800) {
                this.state.removeBullet(i);
            } else {
                //check if this bullet is close enough to hit a player
                for (let id in this.state.players) {
                    // Skip if player was already removed or is dead
                    if (!this.state.players[id] || this.state.players[id].isDead) continue;
                    
                    if (this.state.bullets[i].owner_id != id && !this.state.players[id].isDead) {
                        //because your own bullet shouldn't kill hit and dead players can't be hit
                        let dx = this.state.players[id].x - this.state.bullets[i].x;
                        let dy = this.state.players[id].y - this.state.bullets[i].y;
                        let dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist < 30) {
                            console.log(`Bullet hit player ${id}! Current health: ${this.state.players[id].health}`);

                            // Reduce player health by 10 (so 10 hits = death)
                            this.state.players[id].health -= 10;
                            console.log(`Player ${id} health reduced to: ${this.state.players[id].health}`);

                            this.broadcast({
                                event: "hit",
                                punished_id: id,
                                punisher_id: this.state.bullets[i].owner_id,
                                remaining_health: this.state.players[id].health
                            });

                            // Only remove player if health reaches 0 or below
                            if (this.state.players[id].health <= 0) {
                                console.log(`Player ${id} died!`);
                                this.broadcast({
                                    event: "death",
                                    punished_id: id,
                                    punisher_id: this.state.bullets[i].owner_id
                                });

                                // Mark them as dead but keep them in state
                                this.state.players[id].isDead = true;
                                
                                // Broadcast to all living players that this player is now invisible
                                this.broadcast({
                                    event: "player_died",
                                    dead_player_id: id
                                });
                            }

                            // Remove the bullet after processing the hit
                            this.state.removeBullet(i);
                            break; // Break out of the player loop, not the entire function
                        }
                    }
                }
            }
        }
    }
}