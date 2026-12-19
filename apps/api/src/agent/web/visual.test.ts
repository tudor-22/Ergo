import {encode} from "jpeg-js";
import {it,expect} from "vitest";
import {frameSummary} from "./visual";
it("detects uniform screenshots without needing a vision model",()=>{
 const data=Buffer.alloc(40*40*4,255);
 const summary=()=>frameSummary(encode({width:40,height:40,data}).data);
 expect(summary()).toContain("Nearly uniform");
 data.fill(0,0,40*40*2);
 expect(summary()).not.toContain("Nearly uniform");
 expect(summary()).toContain("40×40");
 expect(frameSummary(Buffer.from("bad image"))).toContain("unavailable");
});
