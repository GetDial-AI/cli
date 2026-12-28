import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderSystemdUnit } from "./systemd.ts";

describe("systemd unit", () => {
  it("contains ExecStart, Restart, WantedBy", () => {
    const unit = renderSystemdUnit({ programArgs: ["/home/x/.local/bin/dial", "listen"] });
    assert.match(unit, /ExecStart=\/home\/x\/\.local\/bin\/dial listen/);
    assert.match(unit, /Restart=on-failure/);
    assert.match(unit, /WantedBy=default\.target/);
  });

  it("joins a multi-arg npx invocation into one ExecStart line", () => {
    const unit = renderSystemdUnit({
      programArgs: ["/home/x/.local/bin/npx", "-y", "@getdial/cli", "listen"],
    });
    assert.match(unit, /ExecStart=\/home\/x\/\.local\/bin\/npx -y @getdial\/cli listen/);
  });

  function execStart(programArgs: string[]): string | undefined {
    return /^ExecStart=(.*)$/m.exec(renderSystemdUnit({ programArgs }))?.[1];
  }

  it("quotes an executable path that contains a space", () => {
    assert.equal(execStart(["/home/x/my tools/dial", "listen"]), '"/home/x/my tools/dial" listen');
  });

  it("escapes quotes, backslashes and percent signs", () => {
    assert.equal(execStart(['/opt/a"b\\c/dial', "listen"]), '"/opt/a\\"b\\\\c/dial" listen');
    assert.equal(execStart(["/opt/50%/dial", "listen"]), "/opt/50%%/dial listen");
  });

  it("doubles $ in arguments but leaves it alone in the executable path", () => {
    assert.equal(execStart(["/opt/$x/dial", "$HOME"]), "/opt/$x/dial $$HOME");
  });

  it("escapes node's directory in the PATH line", () => {
    const original = process.execPath;
    process.execPath = '/opt/50%/a"b/node';
    try {
      const unit = renderSystemdUnit({ programArgs: ["/usr/bin/dial", "listen"] });
      assert.ok(unit.includes('Environment="PATH=/opt/50%%/a\\"b:/usr/local/bin:'));
    } finally {
      process.execPath = original;
    }
  });
});
