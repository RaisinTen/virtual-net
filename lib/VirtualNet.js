const { execSync } = require("child_process");
const NodeClass = require("./Node");

class VirtualNet {
  constructor({ peers = 5, prefix = "10.0.0" } = {}) {
    this.peers = peers;
    this.prefix = prefix;
    this.hub = "node1"; // hub node name
  }

  _exec(cmd) {
    execSync(cmd, { stdio: "inherit" });
  }

  // get a Node object
  node(id) {
    if (id < 1 || id > this.peers)
      throw new Error(`Node ${id} is out of range`);
    return new NodeClass(`node${id}`);
  }

  // get IP of a node
  ip(peer) {
    if (peer < 1 || peer > this.peers)
      throw new Error(`Node ${peer} is out of range`);
    return `${this.prefix}.${peer}`;
  }

  // create the network
  async start() {
    console.log("[*] Cleaning old nodes...");
    for (let i = 1; i <= this.peers; i++) {
      try { this._exec(`sudo ip netns del node${i}`); } catch {}
    }

    console.log("[*] Creating nodes...");
    this._exec(`sudo ip netns add ${this.hub}`);
    for (let i = 2; i <= this.peers; i++) {
      this._exec(`sudo ip netns add node${i}`);
    }

    console.log("[*] Creating bridge in hub node...");
    this._exec(`sudo ip netns exec ${this.hub} ip link add br0 type bridge`);
    this._exec(`sudo ip netns exec ${this.hub} ip addr add ${this.prefix}.1/24 dev br0`);
    this._exec(`sudo ip netns exec ${this.hub} ip link set br0 up`);
    this._exec(`sudo ip netns exec ${this.hub} ip link set lo up`);

    console.log("[*] Creating veth links...");
    for (let i = 2; i <= this.peers; i++) {
      this._exec(`sudo ip link add veth1-${i} type veth peer name veth${i}`);

      this._exec(`sudo ip link set veth1-${i} netns ${this.hub}`);
      this._exec(`sudo ip link set veth${i} netns node${i}`);

      this._exec(`sudo ip netns exec ${this.hub} ip link set veth1-${i} master br0`);
      this._exec(`sudo ip netns exec ${this.hub} ip link set veth1-${i} up`);

      this._exec(`sudo ip netns exec node${i} ip addr add ${this.prefix}.${i}/24 dev veth${i}`);
      this._exec(`sudo ip netns exec node${i} ip link set veth${i} up`);
      this._exec(`sudo ip netns exec node${i} ip link set lo up`);
    }

    console.log("[*] Virtual network ready.");
  }

  // apply latency/loss/bandwidth shaping
  latency(peer, { delay, loss, rate } = {}) {
    const args = [];
    if (delay) args.push(`delay ${delay}`);
    if (loss) args.push(`loss ${loss}`);
    if (rate) args.push(`rate ${rate}`);
    if (args.length === 0) return;
    this._exec(`sudo ip netns exec node${peer} tc qdisc add dev veth${peer} root netem ${args.join(" ")}`);
  }

  // clear network shaping
  clearLatency(peer) {
    try { this._exec(`sudo ip netns exec node${peer} tc qdisc del dev veth${peer} root`); } catch {}
  }

  // remove all nodes
  stop() {
    for (let i = 1; i <= this.peers; i++) {
      try { this._exec(`sudo ip netns del node${i}`); } catch {}
    }
  }
}

module.exports = VirtualNet;
