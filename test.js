const test = require("node:test");
const assert = require("node:assert");
const { VirtualNet } = require("."); // require instead of import
const { execSync } = require("node:child_process");

test("VirtualNet: node creation and IP assignment", async (t) => {
  const net = new VirtualNet({ peers: 3 });
  await net.start();

  t.after(() => net.stop());

  assert.strictEqual(net.ip(1), "10.0.0.1");
  assert.strictEqual(net.ip(2), "10.0.0.2");
  assert.strictEqual(net.ip(3), "10.0.0.3");
});

test("VirtualNet: exec command inside node", async (t) => {
  const net = new VirtualNet({ peers: 2 });
  await net.start();
  t.after(() => net.stop());

  let output = "";
  await new Promise((resolve) => {
    net.node(2).exec("echo helloNode2", (err, stdout, stderr) => {
      assert.ifError(err);
      output = stdout.trim();
      resolve();
    });
  });

  assert.strictEqual(output, "helloNode2");
});

test("VirtualNet: spawn a short-lived process", async (t) => {
  const net = new VirtualNet({ peers: 2 });
  await net.start();
  t.after(() => net.stop());

  // Spawn a simple command and wait for exit
  await new Promise((resolve, reject) => {
    const child = net.node(2).spawn("echo", ["spawnTest"]);
    let output = "";
    child.stdout.on("data", (data) => output += data.toString());
    child.on("exit", () => {
      assert.strictEqual(output.trim(), "spawnTest");
      resolve();
    });
    child.on("error", reject);
  });
});

test("VirtualNet: latency shaping applied and cleared", async (t) => {
  const net = new VirtualNet({ peers: 2 });
  await net.start();
  t.after(() => net.stop());

  // Apply latency
  net.latency(2, { delay: "100ms" });

  // Check tc qdisc exists
  let output = execSync(`sudo ip netns exec node2 tc qdisc show dev veth2`).toString();
  assert.ok(output.includes("netem"), "Netem qdisc should exist");

  // Clear latency
  net.clearLatency(2);

  // Verify netem is gone (noqueue will still exist)
  output = execSync(`sudo ip netns exec node2 tc qdisc show dev veth2`).toString();
  assert.ok(!output.includes("netem"), "Netem qdisc should be removed");
});

test("VirtualNet: node-to-node HTTP communication", async (t) => {
  const net = new VirtualNet({ peers: 3 });
  await net.start();
  t.after(() => net.stop());

  const serverScript = `
    const http = require("http");
    const server = http.createServer((req,res)=>{
      res.end("hello-from-node2");
    });
    server.listen(8080,"0.0.0.0");
  `;

  // Start HTTP server inside node2
  const server = net.node(2).spawn(
    process.execPath,
    ["-e", serverScript],
    { stdio: "ignore" }
  );

  // give server time to start
  await new Promise(r => setTimeout(r, 500));

  // Query from node3
  let output = "";
  await new Promise((resolve, reject) => {
    const client = net.node(3).spawn("curl", ["-s", `http://${net.ip(2)}:8080`]);

    client.stdout.on("data", (d) => output += d.toString());
    client.on("exit", resolve);
    client.on("error", reject);
  });

  assert.strictEqual(output.trim(), "hello-from-node2");

  server.kill();
});
