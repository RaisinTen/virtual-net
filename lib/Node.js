const cp = require("child_process");

class Node {
  constructor(name) {
    this.name = name;
  }

  // spawn a process inside this node
  spawn(cmd, args = [], options = {}) {
    return cp.spawn(
      "sudo",
      ["ip", "netns", "exec", this.name, cmd, ...args],
      options
    );
  }

  // exec a shell command
  exec(command, options = {}) {
    return cp.exec(
      `sudo ip netns exec ${this.name} ${command}`,
      options
    );
  }

  // fork a Node.js module
  fork(modulePath, args = [], options = {}) {
    return cp.spawn(
      "sudo",
      ["ip", "netns", "exec", this.name, process.execPath, modulePath, ...args],
      options
    );
  }

  // interactive shell inside the node
  repl() {
    return cp.spawn(
      "sudo",
      ["ip", "netns", "exec", this.name, "bash"],
      { stdio: "inherit" }
    );
  }
}

module.exports = Node;
