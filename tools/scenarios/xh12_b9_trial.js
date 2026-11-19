// PHASES: setup,wait:1,client,wait:1,resume,wait:1,prep_and_mine,wait:50,forage,wait:760,smelt_start,wait:190,trade_and_home,wait:5,enter_hunting,wait:55,hunt_walk,wait:25,hunt_kill,wait:80,finish
// STATUS_PROTOCOL: 1
// XH12 B-9：从 b8h-ok 同 UUID 自然主档续跑：基地下矿升采矿Lv7、林地伐木升采集Lv7/工程、
// 四炉并烧制64石砖交付当日建设委托、凑足 >=150 铜、真实付费进入猎场 I 完成 3 杀与探索试炼、
// 返回基地并核验晋升前置（留档 xh12-stage-b9-ok，不改配置/不刷血/不给物）。
var XH12B9 = {sequence: 0};

XH12B9.b7Up = [[-879,83,191],[-879,83,192],[-880,83,192],[-880,84,191],[-880,84,190],[-881,85,190],[-882,86,190],[-883,87,190],
  [-884,88,190],[-884,89,191],[-883,90,191],[-882,91,191],[-881,92,191],[-880,93,191],
  [-880,94,190],[-881,95,190],[-882,96,190],[-883,97,190],[-883,98,191],[-882,99,191],
  [-881,100,191],[-880,101,191],[-879,102,191]];
XH12B9.alcove = [[-879,83,192],[-880,83,192],[-881,83,192],[-881,83,193],[-881,83,194],[-881,83,195],[-881,83,196],
  [-881,83,197],[-881,83,198],[-881,83,199],[-881,83,200],[-881,83,201],[-881,83,202],
  [-881,83,201],[-881,83,200],[-881,83,199],[-881,83,198],[-881,83,197],[-881,83,196],
  [-881,83,195],[-881,83,194],[-881,83,193],[-881,83,192],[-880,83,192],[-880,83,193]];
XH12B9.tour = [{"path":[[-878,102,191],[-878,102,192],[-878,101,193],[-877,100,193],[-877,100,192],[-877,100,191],[-876,99,191],[-876,98,190],[-876,98,189],[-876,97,188],[-876,96,187],[-875,96,187]],"logs":[[-874,100,187],[-874,99,187],[-874,98,187],[-874,97,187],[-874,96,187]]},{"path":[[-875,96,186],[-875,96,185],[-875,96,184],[-874,95,184],[-874,96,183]],"logs":[[-875,99,183],[-875,98,183],[-875,97,183],[-875,96,183]]},{"path":[[-874,96,182],[-873,95,182],[-872,95,182],[-871,94,182]],"logs":[[-870,98,182],[-870,97,182],[-870,96,182],[-870,95,182]]},{"path":[[-871,94,181],[-871,94,180],[-871,94,179],[-872,95,179]],"logs":[[-873,99,179],[-873,98,179],[-873,97,179],[-873,96,179],[-873,95,179]]},{"path":[[-872,95,178],[-872,94,177],[-872,94,176],[-871,93,176],[-870,93,176]],"logs":[[-869,97,176],[-869,96,176],[-869,95,176]]},{"path":[[-870,93,177],[-870,93,178],[-870,93,179],[-870,94,180],[-870,94,181],[-871,94,181],[-871,94,182],[-871,94,183],[-871,94,184],[-871,94,185],[-871,94,186],[-871,94,187],[-871,94,188],[-871,94,189],[-870,93,189],[-870,93,190],[-870,93,191],[-869,93,191],[-869,93,192]],"logs":[[-870,95,192],[-870,94,192],[-870,93,192]]},{"path":[[-868,92,192],[-867,91,192],[-867,91,193]],"logs":[[-868,95,193],[-868,94,193],[-868,93,193],[-868,92,193]]},{"path":[[-867,91,194],[-867,92,195],[-867,92,196],[-867,91,197],[-867,91,198],[-868,91,198],[-868,91,199],[-868,91,200]],"logs":[[-867,95,200],[-867,94,200],[-867,93,200],[-867,92,200],[-867,91,200]]},{"path":[[-869,91,200],[-869,91,201],[-870,92,201]],"logs":[[-871,95,201],[-871,94,201],[-871,93,201],[-871,92,201]]},{"path":[[-870,92,200],[-871,92,200],[-872,92,200],[-872,92,199],[-872,93,198],[-873,94,198],[-874,95,198],[-875,96,198],[-876,96,198],[-876,96,199]],"logs":[[-877,100,199],[-877,99,199],[-877,98,199]]},{"path":[[-876,96,200],[-876,96,201],[-876,96,202],[-876,96,203],[-876,96,204],[-876,96,205],[-876,96,206],[-876,97,207],[-876,97,208],[-875,96,208]],"logs":[[-875,100,207],[-875,99,207],[-875,98,207],[-875,97,207],[-875,96,207]]},{"path":[[-876,97,208],[-876,97,207],[-876,96,206],[-876,96,205],[-876,96,204],[-876,96,203],[-876,96,202],[-876,96,201],[-876,96,200],[-876,96,199],[-876,96,198],[-876,96,197],[-876,96,196],[-876,97,195],[-876,98,194],[-877,99,194],[-877,99,195],[-878,100,195],[-878,99,196],[-878,99,197],[-878,99,198],[-878,99,199],[-878,99,200],[-878,99,201],[-878,99,202],[-878,99,203],[-878,99,204],[-878,100,205],[-878,101,206],[-878,102,207],[-878,103,208],[-878,103,209]],"logs":[[-879,106,209],[-879,105,209],[-879,104,209]]},{"path":[[-878,103,210],[-878,103,211],[-878,103,212],[-878,103,213],[-878,103,214],[-878,103,215],[-878,103,216],[-878,104,217],[-878,104,218],[-878,104,219],[-878,104,220],[-878,104,221],[-877,103,221],[-877,103,222],[-877,104,223],[-877,104,224],[-877,104,225],[-877,104,226],[-877,104,227],[-876,103,227],[-876,102,226],[-876,102,225],[-876,101,224],[-876,100,223],[-876,100,222],[-876,100,221],[-876,99,220],[-876,99,219],[-876,99,218],[-876,98,217],[-876,97,216],[-875,96,216],[-874,96,216]],"logs":[[-873,100,216],[-873,99,216],[-873,98,216],[-873,97,216],[-873,96,216]]},{"path":[[-874,96,215],[-873,95,215],[-873,94,214],[-873,94,213],[-873,94,212],[-873,94,211],[-873,94,210],[-873,94,209],[-873,94,208],[-873,94,207],[-873,94,206],[-873,94,205],[-873,94,204],[-873,94,203],[-874,95,203],[-875,96,203],[-876,96,203],[-876,96,202],[-876,96,201],[-876,96,200],[-875,96,200],[-875,96,199],[-874,95,199],[-873,94,199],[-873,94,198],[-872,93,198],[-872,92,199],[-872,92,200],[-872,92,201],[-872,92,202],[-872,92,203],[-872,92,204],[-872,92,205],[-872,92,206],[-872,92,207],[-872,92,208],[-872,92,209],[-872,92,210],[-872,92,211],[-872,92,212],[-872,92,213],[-872,92,214],[-872,92,215],[-871,92,215]],"logs":[[-870,96,215],[-870,95,215],[-870,94,215],[-870,93,215],[-870,92,215]]},{"path":[[-871,92,214],[-870,91,214],[-869,90,214],[-869,90,213],[-869,90,212],[-869,90,211],[-869,90,210],[-869,90,209],[-869,90,208],[-869,90,207],[-869,90,206],[-869,90,205],[-869,90,204],[-869,90,203],[-868,89,203],[-868,88,204],[-868,88,205],[-868,88,206],[-868,88,207],[-868,88,208],[-868,88,209],[-868,88,210],[-868,88,211],[-868,88,212],[-868,88,213],[-867,88,213],[-866,87,213],[-865,87,213],[-864,86,213],[-864,85,214],[-864,85,215],[-863,84,215],[-862,84,215],[-861,84,215],[-861,84,216]],"logs":[[-862,88,216],[-862,87,216],[-862,86,216],[-862,85,216],[-862,84,216]]},{"path":[[-861,84,215],[-861,84,214],[-861,84,213],[-860,84,213],[-859,84,213],[-859,84,212],[-859,84,211]],"logs":[[-860,88,211],[-860,87,211],[-860,86,211],[-860,85,211]]},{"path":[[-859,84,210],[-859,85,209],[-860,86,209],[-861,86,209],[-862,86,209],[-863,86,209],[-864,87,209],[-865,87,209],[-866,88,209],[-867,88,209],[-867,88,208],[-867,88,207]],"logs":[[-866,92,207],[-866,91,207],[-866,90,207],[-866,89,207],[-866,88,207]]},{"path":[[-867,88,206],[-866,88,206],[-865,88,206],[-864,87,206],[-863,87,206],[-862,87,206],[-861,87,206],[-860,87,206],[-859,86,206],[-858,85,206],[-857,84,206],[-857,84,205],[-857,84,204],[-856,84,204],[-855,83,204],[-854,82,204],[-854,82,203],[-853,81,203],[-853,80,204],[-853,79,205],[-853,78,206],[-853,77,207],[-853,76,208],[-853,75,209],[-853,75,210],[-853,74,211],[-853,73,212],[-853,72,213],[-853,72,214],[-853,71,215],[-853,71,216],[-853,70,217],[-853,70,218],[-853,69,219],[-853,68,220],[-853,67,221],[-853,66,222],[-853,65,223],[-853,64,224],[-853,63,225],[-853,63,226],[-854,64,226],[-854,63,227],[-855,64,227],[-855,63,228],[-855,63,229],[-855,63,230],[-855,64,231],[-855,64,232],[-856,64,232],[-856,64,233],[-856,64,234],[-857,64,234],[-857,64,235],[-858,64,235],[-859,64,235],[-859,63,236],[-859,63,237],[-859,63,238],[-859,63,239],[-859,63,240],[-859,63,241],[-859,63,242],[-859,63,243],[-859,63,244],[-859,63,245],[-859,63,246],[-859,63,247],[-859,63,248],[-859,63,249],[-859,63,250],[-859,63,251],[-859,63,252],[-859,63,253],[-859,63,254],[-859,63,255],[-859,63,256],[-859,63,257],[-859,63,258],[-859,63,259],[-859,63,260],[-859,63,261],[-859,63,262],[-859,63,263],[-859,63,264],[-859,63,265],[-859,63,266],[-859,63,267],[-859,63,268],[-859,63,269],[-860,63,269],[-860,64,270],[-861,64,270],[-861,64,271],[-862,64,271],[-863,64,271],[-863,64,272],[-864,63,272],[-865,63,272],[-865,64,273],[-866,64,273],[-866,65,274],[-866,66,275],[-866,67,276],[-866,68,277],[-866,69,278],[-866,70,279],[-865,71,279],[-864,72,279],[-863,73,279],[-863,74,280],[-862,75,280],[-861,76,280],[-860,76,280],[-860,76,279],[-859,77,279],[-858,78,279],[-857,79,279],[-856,80,279],[-855,80,279],[-854,80,279],[-853,80,279],[-852,80,279],[-851,80,279],[-850,80,279],[-849,80,279],[-848,80,279],[-847,80,279],[-847,81,280],[-847,81,281],[-847,81,282],[-847,81,283],[-847,81,284],[-846,81,284],[-845,80,284],[-844,80,284],[-843,80,284],[-842,80,284],[-841,80,284],[-840,80,284],[-839,80,284],[-838,80,284],[-837,79,284],[-836,78,284],[-835,77,284],[-834,76,284],[-834,77,285],[-833,76,285]],"logs":[[-832,79,285],[-832,78,285],[-832,77,285],[-832,76,285]]},{"path":[[-833,76,286],[-832,76,286],[-832,76,287],[-832,76,288],[-831,76,288]],"logs":[[-830,80,288],[-830,79,288],[-830,78,288],[-830,77,288],[-830,76,288]]},{"path":[[-831,76,289],[-831,76,290],[-830,76,290]],"logs":[[-829,80,290],[-829,79,290],[-829,78,290],[-829,77,290],[-829,76,290]]},{"path":[[-831,76,290],[-831,76,289],[-832,77,289],[-833,78,289],[-834,79,289],[-835,79,289],[-836,80,289],[-837,80,289],[-837,80,290]],"logs":[[-836,84,290],[-836,83,290],[-836,82,290],[-836,81,290],[-836,80,290]]},{"path":[[-837,80,291],[-837,80,292],[-837,80,293],[-837,80,294],[-837,80,295],[-837,80,296]],"logs":[[-838,84,296],[-838,83,296],[-838,82,296]]},{"path":[[-837,80,295],[-836,80,295],[-835,79,295],[-834,79,295],[-833,79,295],[-832,78,295]],"logs":[[-831,82,295],[-831,81,295],[-831,80,295],[-831,79,295],[-831,78,295]]},{"path":[[-832,78,296],[-832,78,297],[-832,78,298],[-832,78,299],[-832,77,300],[-831,77,300]],"logs":[[-830,81,300],[-830,80,300],[-830,79,300],[-830,78,300]]},{"path":[[-832,77,300],[-833,78,300],[-834,79,300],[-835,79,300],[-835,79,301]],"logs":[[-834,83,301],[-834,82,301],[-834,81,301]]},{"path":[[-836,79,301],[-837,80,301],[-838,80,301],[-839,80,301],[-840,80,301],[-841,81,301],[-841,81,300]],"logs":[[-840,85,300],[-840,84,300],[-840,83,300],[-840,82,300]]},{"path":[[-841,81,301],[-841,81,302],[-841,80,303],[-841,80,304],[-841,80,305],[-841,80,306],[-840,80,306],[-839,80,306],[-839,79,307],[-838,79,307],[-838,78,308],[-837,78,308],[-837,77,309],[-837,76,310],[-836,76,310]],"logs":[[-835,80,310],[-835,79,310],[-835,78,310],[-835,77,310],[-835,76,310]]},{"path":[[-836,76,309],[-835,76,309],[-835,77,308],[-835,78,307],[-834,77,307],[-834,77,306],[-833,76,306],[-832,76,306],[-831,76,306],[-830,75,306],[-829,75,306],[-828,75,306],[-827,74,306],[-826,74,306],[-825,74,306],[-825,73,307],[-824,73,307],[-823,72,307],[-823,72,308],[-823,72,309],[-822,71,309],[-822,71,310],[-822,70,311],[-821,69,311],[-821,68,312],[-822,68,312],[-823,68,312],[-824,68,312],[-825,67,312],[-826,68,312],[-827,68,312],[-828,68,312],[-829,68,312],[-829,69,313],[-830,70,313],[-831,71,313],[-831,72,312],[-831,72,311]],"logs":[[-832,74,311],[-832,73,311],[-832,72,311]]},{"path":[[-831,72,312],[-831,71,313],[-831,70,314],[-830,69,314]],"logs":[[-829,73,314],[-829,72,314],[-829,71,314],[-829,70,314],[-829,69,314]]},{"path":[[-830,70,313],[-829,69,313],[-829,68,312],[-828,68,312],[-827,68,312],[-827,67,311]],"logs":[[-826,71,311],[-826,70,311],[-826,69,311],[-826,68,311],[-826,67,311]]},{"path":[[-827,68,312],[-826,68,312],[-825,67,312],[-824,68,312],[-823,68,312],[-822,68,312],[-821,68,312],[-821,69,311],[-822,70,311],[-822,71,310],[-822,71,309],[-823,72,309],[-823,72,308],[-823,72,307],[-824,73,307],[-824,73,306],[-824,74,305],[-824,74,304]],"logs":[[-823,78,304],[-823,77,304],[-823,76,304],[-823,75,304],[-823,74,304]]},{"path":[[-824,74,305],[-824,73,306],[-823,73,306],[-822,72,306],[-821,72,306]],"logs":[[-820,76,306],[-820,75,306],[-820,74,306],[-820,73,306],[-820,72,306]]},{"path":[[-821,71,307],[-821,71,308],[-821,71,309],[-821,70,310],[-821,69,311],[-821,68,312],[-821,68,313],[-821,67,314],[-821,67,315],[-821,66,316],[-821,65,317],[-821,64,318],[-821,64,319],[-821,64,320],[-821,64,321]],"logs":[[-822,68,321],[-822,67,321],[-822,66,321],[-822,65,321],[-822,64,321]]},{"path":[[-820,64,321],[-819,63,321],[-818,63,321]],"logs":[[-818,67,320],[-818,66,320],[-818,65,320],[-818,64,320],[-818,63,320]]},{"path":[[-819,63,321],[-820,64,321],[-821,64,321],[-821,64,320],[-822,64,320],[-823,64,320],[-824,64,320],[-825,64,320],[-826,64,320],[-827,64,320],[-828,63,320],[-829,63,320],[-830,63,320],[-831,63,320],[-832,63,320],[-833,63,320],[-834,63,320],[-835,63,320],[-836,63,320]],"logs":[[-837,67,320],[-837,66,320],[-837,65,320],[-837,64,320],[-837,63,320]]},{"path":[[-836,64,319],[-837,64,319],[-838,64,319],[-839,64,319],[-840,64,319],[-841,63,319],[-842,63,319],[-843,63,319],[-844,63,319]],"logs":[[-845,67,319],[-845,66,319],[-845,65,319],[-845,64,319],[-845,63,319]]},{"path":[[-844,63,320],[-845,63,320],[-846,63,320]],"logs":[[-847,67,320],[-847,66,320],[-847,65,320],[-847,63,320]]},{"path":[[-846,63,321],[-846,63,322],[-846,63,323],[-845,63,323],[-845,63,324]],"logs":[[-846,67,324],[-846,66,324],[-846,65,324],[-846,64,324],[-846,63,324]]},{"path":[[-845,63,325],[-844,63,325],[-843,63,325],[-842,63,325],[-841,63,325]],"logs":[[-840,65,325],[-840,64,325],[-840,63,325]]},{"path":[[-842,63,325],[-843,63,325],[-844,63,325],[-845,63,325],[-846,63,325],[-846,63,326],[-846,63,327],[-846,63,328],[-846,63,329]],"logs":[[-847,66,329],[-847,65,329],[-847,64,329],[-847,63,329]]}];
XH12B9.returnPath = [[-846,63,328],[-847,63,328],[-848,63,328],[-848,63,327],[-848,63,326],[-848,63,325],[-848,63,324],[-848,63,323],[-849,63,323],[-850,63,323],[-851,63,323],[-851,63,322],[-851,63,321],[-852,63,321],[-853,63,321],[-853,63,320],[-853,63,319],[-853,63,318],[-853,63,317],[-853,63,316],[-853,63,315],[-853,63,314],[-853,63,313],[-853,63,312],[-853,63,311],[-853,63,310],[-853,63,309],[-853,63,308],[-853,63,307],[-853,63,306],[-853,63,305],[-853,63,304],[-854,63,304],[-855,63,304],[-856,63,304],[-857,63,304],[-857,63,303],[-857,63,302],[-857,63,301],[-857,63,300],[-858,63,300],[-859,63,300],[-859,63,299],[-859,63,298],[-860,63,298],[-860,63,297],[-860,63,296],[-860,63,295],[-860,64,294],[-860,64,293],[-860,64,292],[-861,64,292],[-862,63,292],[-862,64,291],[-863,63,291],[-863,64,290],[-864,63,290],[-864,63,289],[-864,64,288],[-865,63,288],[-866,63,288],[-866,63,287],[-867,63,287],[-867,63,286],[-867,64,285],[-868,63,285],[-868,63,284],[-868,64,283],[-868,64,282],[-868,64,281],[-868,64,280],[-868,64,279],[-868,64,278],[-868,64,277],[-868,64,276],[-868,64,275],[-868,64,274],[-868,64,273],[-868,64,272],[-868,63,271],[-867,63,271],[-866,63,271],[-865,63,271],[-864,63,271],[-863,64,271],[-862,64,271],[-861,64,271],[-861,64,270],[-860,64,270],[-860,63,269],[-859,63,269],[-859,63,268],[-859,63,267],[-859,63,266],[-859,63,265],[-859,63,264],[-859,63,263],[-859,63,262],[-859,63,261],[-859,63,260],[-859,63,259],[-859,63,258],[-859,63,257],[-859,63,256],[-859,63,255],[-859,63,254],[-859,63,253],[-859,63,252],[-859,63,251],[-859,63,250],[-859,63,249],[-859,63,248],[-859,63,247],[-859,63,246],[-859,63,245],[-859,63,244],[-859,63,243],[-859,63,242],[-859,63,241],[-859,63,240],[-859,63,239],[-859,63,238],[-859,63,237],[-859,63,236],[-859,64,235],[-858,64,235],[-857,64,235],[-857,64,234],[-856,64,234],[-856,64,233],[-856,64,232],[-856,64,231],[-856,64,230],[-856,64,229],[-856,64,228],[-856,65,227],[-855,64,227],[-855,65,226],[-854,64,226],[-853,63,226],[-853,63,225],[-853,64,224],[-853,65,223],[-853,66,222],[-853,67,221],[-853,68,220],[-853,69,219],[-853,70,218],[-853,70,217],[-853,71,216],[-853,71,215],[-853,72,214],[-853,72,213],[-853,73,212],[-853,74,211],[-853,75,210],[-853,75,209],[-853,76,208],[-853,77,207],[-853,78,206],[-853,79,205],[-853,80,204],[-853,81,203],[-854,82,203],[-855,83,203],[-856,84,203],[-857,85,203],[-858,86,203],[-859,87,203],[-860,87,203],[-861,87,203],[-862,88,203],[-863,88,203],[-864,88,203],[-865,88,203],[-866,88,203],[-867,88,203],[-868,89,203],[-869,90,203],[-870,91,203],[-871,92,203],[-872,92,203],[-872,92,202],[-872,92,201],[-872,92,200],[-872,92,199],[-872,93,198],[-873,94,198],[-874,95,198],[-875,96,198],[-876,96,198],[-876,96,197],[-876,96,196],[-876,97,195],[-876,98,194],[-877,99,194],[-878,100,194],[-878,101,193],[-878,102,192],[-878,102,191],[-879,102,191]];

XH12B9.moveFrames = function (s, q) {
  var dx = q[0] - s[0], dy = q[1] - s[1], dz = q[2] - s[2];
  var duration = dy > 0.1 ? 14 : dy < -0.1 ? 10 : 6, frames = [];
  for (var frame = 1; frame <= duration; frame++) {
    var x, y, z, onG;
    if (dy > 0.1) {
      var f = Math.min(Math.max((frame - 2) / 6, 0), 1);
      x = s[0] + dx * f; z = s[2] + dz * f;
      var v = 0.42, rise = 0;
      for (var t = 0; t < frame; t++) { rise += v; v = (v - 0.08) * 0.98; }
      y = s[1] + rise;
      if (frame >= 8 && y < q[1]) y = q[1];
      if (frame === duration) y = q[1];
      onG = frame >= 9 && Math.abs(y - q[1]) < 0.01;
    } else if (dy < -0.1) {
      if (frame <= 6) {
        var f1 = frame / 6;
        x = s[0] + dx * f1; z = s[2] + dz * f1; y = s[1]; onG = frame <= 4;
      } else {
        var f2 = (frame - 6) / (duration - 6);
        x = q[0]; z = q[2]; y = s[1] + dy * f2; onG = frame === duration;
      }
    } else {
      var f0 = Math.min(frame / duration, 1);
      x = s[0] + dx * f0; z = s[2] + dz * f0; y = s[1]; onG = true;
    }
    frames.push([x, y, z, onG]);
  }
  return frames;
};
XH12B9.clearanceCells = function (s, q) {
  var keys = {}, cells = [], previous = s;
  XH12B9.moveFrames(s, q).forEach(function (frame) {
    var minX = Math.min(previous[0], frame[0]) - 0.30000002;
    var maxX = Math.max(previous[0], frame[0]) + 0.30000002;
    var minY = Math.min(previous[1], frame[1]);
    var maxY = Math.max(previous[1], frame[1]) + 1.80000002;
    var minZ = Math.min(previous[2], frame[2]) - 0.30000002;
    var maxZ = Math.max(previous[2], frame[2]) + 0.30000002;
    for (var x = Math.floor(minX); x < Math.ceil(maxX); x++)
      for (var y = Math.floor(minY); y < Math.ceil(maxY); y++)
        for (var z = Math.floor(minZ); z < Math.ceil(maxZ); z++) {
          var key = x + ',' + y + ',' + z;
          if (!keys[key]) { keys[key] = true; cells.push([x, y, z]); }
        }
    previous = frame;
  });
  return cells;
};
XH12B9.stepClearance = function (a, b) {
  var s = [a[0] + 0.5, a[1], a[2] + 0.5], q = [b[0] + 0.5, b[1], b[2] + 0.5];
  var keys = {}, cells = [];
  XH12B9.clearanceCells(s, q).concat(XH12B9.clearanceCells(q, s)).forEach(function (cell) {
    var key = cell.join(',');
    if (!keys[key]) { keys[key] = true; cells.push(cell); }
  });
  return cells;
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var HitResult = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Box = Java.loadClass('net.minecraft.world.phys.AABB');
      var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');
      var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      }
      function findItem(p, id, minDurabilityLeft) {
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) {
            var maxDamage = Number(v.getMaxDamage());
            if (minDurabilityLeft && maxDamage > 0 && maxDamage - Number(v.getDamageValue()) < minDurabilityLeft) continue;
            return i;
          }
        }
        return -1;
      }
      function findEmptySlot(p) {
        for (var i = 0; i < 36; i++) if (p.getInventory().getItem(i).isEmpty()) return i;
        return -1;
      }
      function snapshot(p) {
        return {
          uuid: String(p.uuid), dim: String(p.serverLevel().dimension),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), max_health: Number(p.getMaxHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          stage: Number(LDLevel.stage(p)), balance: Number(LDShop.balance(LDShop.snapshot(p))),
          cobblestone: count(p, 'minecraft:cobblestone'),
          birch_log: count(p, 'minecraft:birch_log'),
          stone_bricks: count(p, 'minecraft:stone_bricks'),
          source_gem: count(p, 'ars_nouveau:source_gem'),
          foraging_lv: Number(LDSkills.level(p, 'foraging')),
          mining_lv: Number(LDSkills.level(p, 'mining')),
          engineering_lv: Number(LDSkills.level(p, 'engineering'))
        };
      }
      function chestSnapshot(w) {
        var be = w.getBlockEntity(new Pos(-878, 83, 190));
        if (!be) return null;
        var out = [];
        for (var i = 0; i < be.getContainerSize(); i++) {
          var v = be.getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      }
      var releaseForced = function () {
        if (!XH12B9.forced) return [];
        var errors = [];
        XH12B9.forced.forEach(function (row) {
          try { row[0].setChunkForced(Number(row[1]), Number(row[2]), false); }
          catch (err) { errors.push(String(err)); }
        });
        XH12B9.forced = [];
        return errors;
      };
      function cleanup() {
        var p = XH12B9.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { errors = errors.concat(releaseForced()); } catch (err) { errors.push(String(err)); }
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B9.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B9.sequence, state: state,
          failure: XH12B9.firstFailure || null
        });
      };
      if (!XH12B9.firstFailure) XH12B9.signal(XH12B9.done ? 'completed' : 'running');
      XH12B9.fail = function (err) {
        if (XH12B9.firstFailure) return;
        XH12B9.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B9.error = String(err);
        XH12B9.active = false;
        if (XH12B9.hb) XH12B9.hb.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B9.firstFailure,
          status: XH12B9.status, progress: XH12B9.progress || null, notes: notes};
        try { if (XH12B9.p) f.player = snapshot(XH12B9.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B9.signal('failed');
      };
      var later = function (t, fn) {
        server.scheduleInTicks(t, function () {
          try { if (!XH12B9.firstFailure) fn(); }
          catch (err) { XH12B9.fail(err); }
        });
      };
      var free = function (pos) {
        var w = XH12B9.p.serverLevel();
        return w.hasChunkAt(pos) && w.getBlockState(pos).getCollisionShape(w, pos).isEmpty() &&
          w.getBlockState(pos).getFluidState().isEmpty();
      };
      var lookAt = function (p, tx, ty, tz) {
        var eye = p.getEyePosition(), dx = tx - eye.x(), dy = ty - eye.y(), dz = tz - eye.z();
        var hd = Math.sqrt(dx * dx + dz * dz);
        p.yRot = Math.atan2(-dx, dz) * 180 / Math.PI;
        p.xRot = -Math.atan2(dy, hd) * 180 / Math.PI;
      };
      var aimOffsets = [[0.5,0.5,0.5],[0.5,0.82,0.5],[0.5,0.94,0.5],[0.5,0.18,0.5],
        [0.18,0.5,0.5],[0.82,0.5,0.5],[0.5,0.5,0.18],[0.5,0.5,0.82],
        [0.05,0.5,0.5],[0.95,0.5,0.5],[0.5,0.5,0.05],[0.5,0.5,0.95]];
      var findHit = function (p, w, bx, by, bz) {
        var pos = new Pos(bx, by, bz), eye = p.getEyePosition();
        for (var i = 0; i < aimOffsets.length; i++) {
          var o = aimOffsets[i], target = new Vec3(bx + o[0], by + o[1], bz + o[2]);
          var hit = w.clip(new ClipContext(eye, target, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
          if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(pos)) return {hit: hit, point: target};
        }
        return null;
      };
      var ensureHotbar = function (p, id, minDurabilityLeft, targetSlot) {
        var idx = findItem(p, id, minDurabilityLeft);
        if (idx < 0) return false;
        if (idx < 9) { p.getInventory().selected = idx; return true; }
        p.doCloseContainer();
        p.initInventoryMenu();
        Menus.click(p, idx, 0, Click.PICKUP);
        Menus.click(p, 36 + targetSlot, 0, Click.PICKUP);
        Menus.click(p, idx, 0, Click.PICKUP);
        p.doCloseContainer();
        p.getInventory().selected = targetSlot;
        return true;
      };
      var dropJunkIfCrowded = function (p) {
        var empty = 0;
        for (var s = 0; s < 36; s++) if (p.getInventory().getItem(s).isEmpty()) empty++;
        if (empty > 4) return;
        var dropIds = {
          'minecraft:birch_sapling': true, 'minecraft:oak_sapling': true, 'minecraft:stick': true,
          'minecraft:dirt': true, 'minecraft:gravel': true, 'minecraft:wheat_seeds': true,
          'farmersdelight:cabbage_seeds': true, 'minecraft:flint': true, 'minecraft:rotten_flesh': true,
          'minecraft:bone': true, 'born_in_chaos_v1:fused_bone': true, 'minecraft:spider_eye': true,
          'minecraft:string': true, 'minecraft:feather': true, 'minecraft:apple': true
        };
        var cobbleSeen = 0, logSeen = 0, toThrow = [];
        for (var i = 9; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (st.isEmpty()) continue;
          var id = String(st.id);
          if (id === 'minecraft:cobblestone') {
            cobbleSeen++;
            if (cobbleSeen > 2) toThrow.push(i);
          } else if (id === 'minecraft:birch_log') {
            logSeen++;
            if (logSeen > 2) toThrow.push(i);
          } else if (id === 'minecraft:stone_pickaxe' && Number(st.getMaxDamage()) - Number(st.getDamageValue()) <= 2) {
            toThrow.push(i);
          } else if (dropIds[id]) {
            toThrow.push(i);
          }
        }
        if (!toThrow.length) return;
        p.doCloseContainer();
        p.initInventoryMenu();
        toThrow.forEach(function (slot) { Menus.click(p, slot, 1, Click.THROW); });
        p.doCloseContainer();
      };
      var defendNearby = function (done, swings) {
        var p = XH12B9.p, w = p.serverLevel(), used = swings || 0;
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家死亡');
        if (used >= 40) { done(); return; }
        var target = null, bestD = 99;
        w.getEntitiesOfClass(Monster, p.getBoundingBox().inflate(3.8)).forEach(function (m) {
          if (!m.isAlive() || m.isRemoved() || !p.hasLineOfSight(m)) return;
          var d = Number(p.distanceTo(m));
          if (d <= 3.5 && d < bestD) { bestD = d; target = m; }
        });
        if (!target) { done(); return; }
        if (!ensureHotbar(p, 'minecraft:stone_sword', 2, 1)) throw Error('缺少可用石剑自卫');
        p.getInventory().selected = 1;
        if (Number(p.getAttackStrengthScale(0.5)) >= 0.9) {
          lookAt(p, Number(target.getX()), Number(target.getEyeY()), Number(target.getZ()));
          p.attack(target);
          later(2, function () { defendNearby(done, used + 1); });
          return;
        }
        later(2, function () { defendNearby(done, used); });
      };
      var eatIfHungry = function (done) {
        var p = XH12B9.p;
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家死亡');
        var food = Number(p.getFoodData().getFoodLevel());
        var need = food < 18 || (food < 20 && Number(p.getHealth()) < Number(p.getMaxHealth()) - 1.0);
        if (!need || count(p, 'minecraft:bread') <= 0) { done(); return; }
        if (!ensureHotbar(p, 'minecraft:bread', 1, 7)) { done(); return; }
        p.getInventory().selected = 7;
        p.gameMode.useItem(p, p.serverLevel(), p.getMainHandItem(), Hand.MAIN_HAND);
        var started = Number(server.tickCount);
        var waitEat = function () {
          if (!p.isAlive()) throw Error('玩家进食期间死亡');
          if (!p.isUsingItem() || Number(server.tickCount) - started >= 45) { done(); return; }
          later(5, waitEat);
        };
        later(10, waitEat);
      };
      var digBlock = function (bx, by, bz, done, waitTicks, toolId, targetSlot) {
        var p = XH12B9.p, w = p.serverLevel();
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家死亡');
        var pos = new Pos(bx, by, bz), bid = String(w.getBlock(bx, by, bz).id);
        if (bid === 'minecraft:air' || bid === 'minecraft:cave_air') { done(); return; }
        if (!ensureHotbar(p, toolId || 'minecraft:stone_pickaxe', 2, targetSlot === undefined ? 6 : targetSlot))
          throw Error('缺少工具 ' + (toolId || 'minecraft:stone_pickaxe'));
        var hitInfo = findHit(p, w, bx, by, bz);
        if (!hitInfo) { done(); return; }
        lookAt(p, hitInfo.point.x, hitInfo.point.y, hitInfo.point.z);
        var face = hitInfo.hit.getDirection(), tries = 0, wt = waitTicks || 16;
        var attempt = function () {
          tries++;
          p.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B9.sequence++);
          later(wt, function () {
            p.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B9.sequence++);
            var after = String(w.getBlock(bx, by, bz).id);
            if (after !== 'minecraft:air' && after !== 'minecraft:cave_air') {
              if (tries < 3) { wt += 12; attempt(); return; }
              throw Error('破坏未完成 ' + bx + ',' + by + ',' + bz + ' after=' + after);
            }
            later(toolId === 'minecraft:stone_axe' ? 4 : 2, done);
          });
        };
        attempt();
      };
      var stepTo = function (nx, ny, nz, done) {
        var p = XH12B9.p;
        var q = [nx + 0.5, ny, nz + 0.5];
        var sx = Number(p.getX()), sy = Number(p.getY()), sz = Number(p.getZ());
        var pos = new Pos(nx, Math.floor(ny), nz), head = new Pos(nx, Math.floor(ny) + 1, nz);
        var below = new Pos(nx, Math.floor(ny) - 1, nz);
        var supportShape = p.serverLevel().getBlockState(below).getCollisionShape(p.serverLevel(), below);
        var supportTop = supportShape.isEmpty() ? null : Math.floor(ny) - 1 + Number(supportShape.bounds().maxY);
        if (!free(pos) || !free(head) || supportShape.isEmpty() || supportTop === null || Math.abs(supportTop - ny) > 0.02)
          throw Error('移动目标空间或支撑不符 target=' + nx + ',' + ny + ',' + nz + ' supportTop=' + supportTop);
        var frames = XH12B9.moveFrames([sx, sy, sz], q), frame = 0, duration = frames.length;
        var advance = function () {
          var next = frames[frame++];
          var x = next[0], y = next[1], z = next[2], onG = next[3];
          var box = p.getBoundingBox().move(x - Number(p.getX()), y - Number(p.getY()), z - Number(p.getZ()));
          if (!p.serverLevel().noCollision(p, box)) throw Error('移动包围盒碰撞 ' + nx + ',' + ny + ',' + nz + ' frame=' + frame);
          p.connection.handleMovePlayer(new Move(x, y, z, onG));
          if (frame < duration) { later(1, advance); return; }
          done();
        };
        later(1, advance);
      };
      var walkCells = function (cells, digProtected, done) {
        var index = 0;
        var next = function () {
          if (index >= cells.length) { done(); return; }
          var cell = cells[index], w = XH12B9.p.serverLevel();
          var p = XH12B9.p;
          eatIfHungry(function () {
            defendNearby(function () {
              dropJunkIfCrowded(p);
              var current = [Math.floor(Number(p.getX())), Number(p.getY()), Math.floor(Number(p.getZ()))];
              var clearance = XH12B9.stepClearance(current, cell);
              var broken = 0;
              var pickNextDig = function () {
                var solids = [];
                clearance.forEach(function (c) {
                  var pos = new Pos(c[0], c[1], c[2]), st = w.getBlockState(pos);
                  if (!st.getCollisionShape(w, pos).isEmpty()) {
                    if (digProtected[c.join(',')]) throw Error('受保护位置不可破坏 ' + c);
                    solids.push(c);
                  }
                });
                if (!solids.length) return null;
                var eye = p.getEyePosition();
                solids.sort(function (a, b) {
                  var da = (a[0] + 0.5 - eye.x()) * (a[0] + 0.5 - eye.x()) +
                    (a[1] + 0.5 - eye.y()) * (a[1] + 0.5 - eye.y()) +
                    (a[2] + 0.5 - eye.z()) * (a[2] + 0.5 - eye.z());
                  var db = (b[0] + 0.5 - eye.x()) * (b[0] + 0.5 - eye.x()) +
                    (b[1] + 0.5 - eye.y()) * (b[1] + 0.5 - eye.y()) +
                    (b[2] + 0.5 - eye.z()) * (b[2] + 0.5 - eye.z());
                  return da - db;
                });
                for (var si = 0; si < solids.length; si++) {
                  var sc = solids[si];
                  if (findHit(p, w, sc[0], sc[1], sc[2])) return sc;
                }
                throw Error('前进阻挡无法视线命中 ' + solids[0].join(',') + ' current=' + current.join(','));
              };
              var ensureBridgeIfWater = function () {
                var bx = cell[0], by = Math.floor(cell[1]) - 1, bz = cell[2];
                var bPos = new Pos(bx, by, bz), bst = w.getBlockState(bPos);
                if (!bst.getCollisionShape(w, bPos).isEmpty() || bst.getFluidState().isEmpty()) return;
                if (!ensureHotbar(p, 'minecraft:cobblestone', 1, 4)) return;
                var dirs = [[0,-1,0,Dir.UP],[1,0,0,Dir.WEST],[-1,0,0,Dir.EAST],[0,0,1,Dir.NORTH],[0,0,-1,Dir.SOUTH]];
                for (var di = 0; di < dirs.length; di++) {
                  var ox = dirs[di][0], oy = dirs[di][1], oz = dirs[di][2], face = dirs[di][3];
                  var adj = new Pos(bx + ox, by + oy, bz + oz);
                  if (w.getBlockState(adj).getCollisionShape(w, adj).isEmpty()) continue;
                  var hx = adj.x + 0.5 - ox * 0.49, hy = adj.y + 0.5 - oy * 0.49, hz = adj.z + 0.5 - oz * 0.49;
                  lookAt(p, hx, hy, hz);
                  p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, new Hit(new Vec3(hx, hy, hz), face, adj, false));
                  if (!w.getBlockState(bPos).getCollisionShape(w, bPos).isEmpty()) break;
                }
              };
              var run = function () {
                var d = pickNextDig();
                if (!d) {
                  ensureBridgeIfWater();
                  stepTo(cell[0], cell[1], cell[2], function () {
                    index++;
                    if (index % 15 === 0) XH12B9.signal('running');
                    next();
                  });
                  return;
                }
                broken++;
                if (broken > 40) throw Error('单步清障超过上限 ' + cell.join(','));
                digBlock(d[0], d[1], d[2], run, 16, 'minecraft:stone_pickaxe', 6);
              };
              run();
            });
          });
        };
        next();
      };
      var openTable = function () {
        var p = XH12B9.p, w = p.serverLevel();
        p.getInventory().selected = 6;
        var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 191.5),
          ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
        if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(new Pos(-878, 83, 191)))
          throw Error('工作台视线受阻 ' + String(ray.getBlockPos()));
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, ray);
        if (Number(Menus.slotCount(p)) !== 46) throw Error('未打开工作台菜单');
      };
      var openFurnaceAt = function (fx, fy, fz) {
        var p = XH12B9.p, w = p.serverLevel();
        p.getInventory().selected = 6;
        var hitInfo = findHit(p, w, fx, fy, fz);
        if (!hitInfo) throw Error('熔炉视线受阻 ' + fx + ',' + fy + ',' + fz);
        lookAt(p, hitInfo.point.x, hitInfo.point.y, hitInfo.point.z);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hitInfo.hit);
        if (Number(Menus.slotCount(p)) !== 39) throw Error('未打开熔炉菜单');
      };
      var fslot = function (i) { return i < 9 ? 30 + i : i - 6; };
      var putFurnace = function (id, maxN, targetSlot) {
        var p = XH12B9.p, left = Math.min(maxN, count(p, id));
        if (left <= 0) return 0;
        var putTotal = left;
        while (left > 0) {
          var i = findItem(p, id);
          if (i < 0) break;
          var stackCount = Number(p.getInventory().getItem(i).getCount());
          var take = Math.min(left, stackCount);
          Menus.click(p, fslot(i), 0, Click.PICKUP);
          for (var j = 0; j < take; j++) Menus.click(p, targetSlot, 1, Click.PICKUP);
          if (!Menus.carried(p).isEmpty()) Menus.click(p, fslot(i), 0, Click.PICKUP);
          left -= take;
        }
        return putTotal;
      };
      var cslot = function (i) { return i < 9 ? 37 + i : i + 1; };
      var putOne = function (id, gridSlot) {
        var p = XH12B9.p, idx = findItem(p, id);
        if (idx < 0) throw Error('合成缺少 ' + id);
        Menus.click(p, cslot(idx), 0, Click.PICKUP);
        Menus.click(p, gridSlot, 1, Click.PICKUP);
        if (!Menus.carried(p).isEmpty()) Menus.click(p, cslot(idx), 0, Click.PICKUP);
      };
      var takeResult = function (expectedId) {
        var p = XH12B9.p, out = Menus.slotItem(p, 0);
        if (String(out.id) !== expectedId)
          throw Error('工作台产物不符 expected=' + expectedId + ' got=' + String(out.id));
        var before = count(p, expectedId);
        Menus.click(p, 0, 0, Click.QUICK_MOVE);
        if (count(p, expectedId) <= before) {
          var empty = findEmptySlot(p);
          if (empty < 0) throw Error('背包满，无法取出产物 ' + expectedId);
          if (Menus.carried(p).isEmpty()) Menus.click(p, 0, 0, Click.PICKUP);
          Menus.click(p, cslot(empty), 0, Click.PICKUP);
        }
      };
      var placeBlockOn = function (p, bx, by, bz, id) {
        var w = p.serverLevel(), before = count(p, id);
        if (!ensureHotbar(p, id, 1, 4)) throw Error('缺少可放置 ' + id);
        var support = new Pos(bx, by - 1, bz);
        lookAt(p, bx + 0.5, by - 0.05, bz + 0.5);
        var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(bx + 0.5, by - 0.05, bz + 0.5),
          ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
        if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(support))
          throw Error('放置视线受阻 ' + bx + ',' + by + ',' + bz + ' hit=' + String(ray.getBlockPos()));
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec3(bx + 0.5, by, bz + 0.5), Dir.UP, support, false));
        if (String(w.getBlock(bx, by, bz).id) !== id || count(p, id) >= before)
          throw Error('放置失败 ' + id + ' at ' + bx + ',' + by + ',' + bz);
      };

      try {
        if (phase === 'setup') {
          XH12B9.active = true;
          XH12B9.done = false;
          XH12B9.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B9.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B9.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B9.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          XH12B9.initialChest = chestSnapshot(fresh.serverLevel());
          notes['初始'] = snapshot(fresh);
          notes['箱存初始'] = XH12B9.initialChest;
          checks['b8h-ok 进度连续'] = notes['初始'].uuid === '57f26225-4ce0-4331-9dfa-1208fc496ad3' &&
            notes['初始'].level === 2 && notes['初始'].xp === 351 && notes['初始'].balance === 58 &&
            notes['初始'].source_gem >= 5 && XHResearch.completed(fresh, 'xh1:research_source_gem');
          if (!checks['b8h-ok 进度连续']) throw Error('b8h-ok 初始进度不符');
        } else if (phase === 'client') {
          XH12B9.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B9.scan = function () {
            var h = XH12B9.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B9.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B9.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B9.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              if (!XH12B9.firstFailure) XH12B9.signal(XH12B9.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12B9.fail('心跳异常: ' + err); }
          };
          XH12B9.pulse = function () {
            if (XH12B9.hb && XH12B9.hb.active) {
              XH12B9.scan();
              if (XH12B9.hb.active) server.scheduleInTicks(20, XH12B9.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B9.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B9.scan();
          var p0 = XH12B9.p;
          p0.connection.handleMovePlayer(new Move(p0.getX(), p0.getY(), p0.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p0) &&
            XH12B9.conn.isConnected() && !p0.isCreative() && !p0.isSpectator();
        } else if (phase === 'prep_and_mine') {
          var p = XH12B9.p, w = p.serverLevel();
          XH12B9.status = '基地合成斧与熔炉并掘石升采矿Lv7';
          var chunks = {};
          XH12B9.b7Up.concat(XH12B9.returnPath).forEach(function (c) {
            chunks[(c[0] >> 4) + ',' + (c[2] >> 4)] = [c[0] >> 4, c[2] >> 4];
          });
          XH12B9.tour.forEach(function (seg) {
            seg.path.forEach(function (c) {
              chunks[(c[0] >> 4) + ',' + (c[2] >> 4)] = [c[0] >> 4, c[2] >> 4];
            });
          });
          XH12B9.forced = [];
          Object.keys(chunks).forEach(function (k) {
            var r = chunks[k];
            w.setChunkForced(r[0], r[1], true);
            XH12B9.forced.push([w, r[0], r[1]]);
          });
          // 合成 1 把备用石斧（用 2 奥术木板做木棍 + 3 圆石）+ 3 个熔炉（24 圆石）
          openTable();
          putOne('ars_nouveau:archwood_planks', 1);
          putOne('ars_nouveau:archwood_planks', 4);
          takeResult('minecraft:stick');
          putOne('minecraft:cobblestone', 1);
          putOne('minecraft:cobblestone', 2);
          putOne('minecraft:cobblestone', 4);
          putOne('minecraft:stick', 5);
          putOne('minecraft:stick', 8);
          takeResult('minecraft:stone_axe');
          for (var f = 0; f < 3; f++) {
            [1,2,3,4,6,7,8,9].forEach(function (s) { putOne('minecraft:cobblestone', s); });
            takeResult('minecraft:furnace');
          }
          p.doCloseContainer();
          var prot = {'-879,83,190': true, '-878,83,190': true, '-878,83,191': true, '-878,83,192': true, '-880,83,191': true};
          walkCells(XH12B9.alcove, prot, function () {
            // 再挖 (-880, 83..84, 194) 以放置第 4 座熔炉
            digBlock(-880, 84, 194, function () {
              digBlock(-880, 83, 194, function () {
                placeBlockOn(p, -880, 83, 194, 'minecraft:furnace');
                placeBlockOn(p, -881, 83, 193, 'minecraft:furnace');
                walkCells([[-880, 83, 192]], prot, function () {
                  placeBlockOn(p, -881, 83, 192, 'minecraft:furnace');
                  walkCells([[-879, 83, 192], [-879, 83, 191]], prot, function () {
                    XH12B9.prepared = true;
                    XH12B9.status = '基地挖掘与熔炉准备完成';
                    XH12B9.signal('running');
                  });
                });
              }, 16, 'minecraft:stone_pickaxe', 6);
            }, 16, 'minecraft:stone_pickaxe', 6);
          });
          checks['启动基地挖掘与炉具准备'] = true;
        } else if (phase === 'forage') {
          if (!XH12B9.prepared) throw Error('基地准备未完成');
          var p = XH12B9.p, w = p.serverLevel();
          w.setDayTime(1000);
          XH12B9.status = '上地表伐木';
          var prot = {'-879,83,190': true, '-878,83,190': true, '-878,83,191': true, '-878,83,192': true,
            '-880,83,191': true, '-881,83,192': true, '-881,83,193': true, '-880,83,194': true};
          walkCells(XH12B9.b7Up.slice(1), prot, function () {
            var tIdx = 0;
            var nextTree = function () {
              if (tIdx >= XH12B9.tour.length) {
                walkCells(XH12B9.returnPath, prot, function () {
                  walkCells(XH12B9.b7Up.slice(0, -1).reverse(), prot, function () {
                    XH12B9.foraged = true;
                    XH12B9.status = '伐木返回基地';
                    XH12B9.signal('running');
                  });
                });
                return;
              }
              var seg = XH12B9.tour[tIdx++];
              walkCells(seg.path, prot, function () {
                var lIdx = 0;
                var nextLog = function () {
                  if (lIdx >= seg.logs.length) { nextTree(); return; }
                  var l = seg.logs[lIdx++];
                  defendNearby(function () {
                    digBlock(l[0], l[1], l[2], nextLog, 17, 'minecraft:stone_axe', 0);
                  });
                };
                nextLog();
              });
            };
            nextTree();
          });
          checks['启动地表伐木路线'] = true;
        } else if (phase === 'smelt_start') {
          if (!XH12B9.foraged) throw Error('伐木尚未返回基地');
          var p = XH12B9.p, prot = {'-879,83,190': true};
          XH12B9.status = '四炉并烧制石砖原料';
          // 熔炼前先清理多余零堆，保留 >=64 圆石与 >=64 原木并确保 >=3 空槽
          p.doCloseContainer();
          p.initInventoryMenu();
          var seenFullCobble = false, seenFullLog = false, tossSlots = [];
          for (var si = 0; si < 36; si++) {
            var st = p.getInventory().getItem(si);
            if (st.isEmpty()) continue;
            var sid = String(st.id), sc = Number(st.getCount());
            if (sid === 'minecraft:cobblestone') {
              if (!seenFullCobble && sc === 64) seenFullCobble = true;
              else if (count(p, 'minecraft:cobblestone') - sc >= 64) tossSlots.push(si);
            } else if (sid === 'minecraft:birch_log') {
              if (!seenFullLog && sc >= 24) seenFullLog = true;
              else if (count(p, 'minecraft:birch_log') - sc >= 24) tossSlots.push(si);
            } else if (sid === 'born_in_chaos_v1:fused_bone' || sid === 'minecraft:rotten_flesh' || sid === 'minecraft:bone') {
              tossSlots.push(si);
            }
          }
          tossSlots.forEach(function (slot) {
            var mslot = slot < 9 ? 36 + slot : slot;
            Menus.click(p, mslot, 1, Click.THROW);
          });
          p.doCloseContainer();
          // 合成 12 组白桦木板（48 木板，恰好 1 格且够 4×11 燃料）
          openTable();
          for (var k = 0; k < 12; k++) {
            if (count(p, 'minecraft:birch_log') < 1) break;
            putOne('minecraft:birch_log', 1);
            takeResult('minecraft:birch_planks');
          }
          p.doCloseContainer();
          var loadAt = function (stepCells, fx, fy, fz, cb) {
            walkCells(stepCells, prot, function () {
              openFurnaceAt(fx, fy, fz);
              putFurnace('minecraft:cobblestone', 16, 0);
              putFurnace('minecraft:birch_planks', 11, 1);
              p.doCloseContainer();
              cb();
            });
          };
          loadAt([[-879, 83, 192]], -878, 83, 192, function () {
            loadAt([[-880, 83, 192]], -881, 83, 192, function () {
              loadAt([[-880, 83, 193]], -881, 83, 193, function () {
                loadAt([], -880, 83, 194, function () {
                  XH12B9.smeltStarted = true;
                  XH12B9.status = '四座熔炉已装料';
                  XH12B9.signal('running');
                });
              });
            });
          });
          checks['启动四炉并行烧石'] = true;
        } else if (phase === 'trade_and_home') {
          if (!XH12B9.smeltStarted) throw Error('熔炉未装料');
          var p = XH12B9.p, prot = {'-879,83,190': true};
          var takeAt = function (stepCells, fx, fy, fz, cb) {
            walkCells(stepCells, prot, function () {
              openFurnaceAt(fx, fy, fz);
              var out = Menus.slotItem(p, 2);
              if (!out.isEmpty()) Menus.click(p, 2, 0, Click.QUICK_MOVE);
              p.doCloseContainer();
              cb();
            });
          };
          takeAt([], -880, 83, 194, function () {
            takeAt([], -881, 83, 193, function () {
              takeAt([[-880, 83, 192]], -881, 83, 192, function () {
                takeAt([[-879, 83, 192]], -878, 83, 192, function () {
                  walkCells([[-879, 83, 191]], prot, function () {
                    if (count(p, 'minecraft:stone') < 64) throw Error('烧石不足64: ' + count(p, 'minecraft:stone'));
                    openTable();
                    for (var n = 0; n < 16; n++) {
                      [1, 2, 4, 5].forEach(function (s) { putOne('minecraft:stone', s); });
                      takeResult('minecraft:stone_bricks');
                    }
                    p.doCloseContainer();
                    if (count(p, 'minecraft:stone_bricks') < 64) throw Error('石砖不足64');
                    // 交付建设日常委托
                    var balBeforeOrder = Number(LDShop.balance(LDShop.snapshot(p)));
                    LDGui.open(p, 'orders');
                    var orderSlot = -1;
                    for (var si = 0; si < p.containerMenu.slots.size(); si++) {
                      if (String(p.containerMenu.getSlot(si).getItem().id) === 'minecraft:stone_bricks') { orderSlot = si; break; }
                    }
                    if (orderSlot < 0) throw Error('委托页未找到建设石材单');
                    p.containerMenu.clicked(orderSlot, 0, Click.PICKUP, p);
                    p.doCloseContainer();
                    var balAfterOrder = Number(LDShop.balance(LDShop.snapshot(p)));
                    // 如铜币仍不足 158，卖出多余圆石
                    if (balAfterOrder < 158 && count(p, 'minecraft:cobblestone') >= 64) {
                      LDGui.open(p, 'shop_sell');
                      var cobSlot = -1;
                      for (var ci = 0; ci < p.containerMenu.slots.size(); ci++) {
                        if (String(p.containerMenu.getSlot(ci).getItem().id) === 'minecraft:cobblestone') { cobSlot = ci; break; }
                      }
                      while (cobSlot >= 0 && Number(LDShop.balance(LDShop.snapshot(p))) < 158 && count(p, 'minecraft:cobblestone') >= 64) {
                        p.containerMenu.clicked(cobSlot, 0, Click.PICKUP, p);
                      }
                      p.doCloseContainer();
                    }
                    // 保存基地为家
                    LDGui.open(p, 'homes');
                    p.containerMenu.clicked(10, 0, Click.PICKUP, p);
                    p.containerMenu.clicked(24, 0, Click.PICKUP, p);
                    if (String(p.containerMenu.getSlot(29).getItem().id) === 'minecraft:lime_dye') {
                      p.containerMenu.clicked(29, 0, Click.PICKUP, p);
                    }
                    p.doCloseContainer();
                    XH12B9.readyForTrial = true;
                    notes['交单后'] = snapshot(p);
                    notes['建设单增量'] = balAfterOrder - balBeforeOrder;
                    XH12B9.status = '铜币与家园已就绪';
                    XH12B9.signal('running');
                  });
                });
              });
            });
          });
          checks['启动制砖交单与存家'] = true;
        } else if (phase === 'enter_hunting') {
          if (!XH12B9.readyForTrial) throw Error('交易与存家未完成');
          var p = XH12B9.p;
          var balBefore = Number(LDShop.balance(LDShop.snapshot(p)));
          if (balBefore < 150) throw Error('铜币不足 150（50猎场+100晋升）: ' + balBefore);
          LDGui.open(p, 'services');
          p.containerMenu.clicked(12, 0, Click.PICKUP, p);
          p.containerMenu.clicked(29, 0, Click.PICKUP, p);
          p.doCloseContainer();
          XH12B9.scan();
          if (p.isChangingDimension()) p.hasChangedDimension();
          var hWorld = p.serverLevel();
          checks['付费进入猎场I'] = String(hWorld.dimension) === 'liandong:hunting';
          checks['扣除50路费后仍余>=100铜'] = Number(LDShop.balance(LDShop.snapshot(p))) === balBefore - 50 &&
            Number(LDShop.balance(LDShop.snapshot(p))) >= 100;
          if (!checks['付费进入猎场I'] || !checks['扣除50路费后仍余>=100铜'])
            throw Error('猎场I进入或扣费异常 dim=' + String(hWorld.dimension) + ' bal=' + LDShop.balance(LDShop.snapshot(p)));
          XH12B9.hWorld = hWorld;
          XH12B9.landing = XHHunting.landing('hunting_1');
          var lx = Math.floor(Number(XH12B9.landing.x)) >> 4, lz = Math.floor(Number(XH12B9.landing.z)) >> 4;
          for (var fx = -2; fx <= 2; fx++) for (var fz = -2; fz <= 2; fz++) {
            hWorld.setChunkForced(lx + fx, lz + fz, true);
            XH12B9.forced.push([hWorld, lx + fx, lz + fz]);
          }
          server.overworld().setDayTime(18000);
          hWorld.setDayTime(18000);
          notes['入场快照'] = snapshot(p);
          XH12B9.status = '在猎场安全区等待夜晚刷怪';
        } else if (phase === 'hunt_walk') {
          var p = XH12B9.p, hw = XH12B9.hWorld;
          var groundAt = function (world, x, z, nearY) {
            var y = Math.floor(nearY);
            while (y < 140 && (!world.getBlockState(new Pos(x, y, z)).getCollisionShape(world, new Pos(x, y, z)).isEmpty() ||
              !world.getBlockState(new Pos(x, y + 1, z)).getCollisionShape(world, new Pos(x, y + 1, z)).isEmpty())) y++;
            while (y > 40 && world.getBlockState(new Pos(x, y - 1, z)).getCollisionShape(world, new Pos(x, y - 1, z)).isEmpty()) y--;
            return y;
          };
          var startX = Number(p.getX()), startZ = Number(p.getZ()), curY = Number(p.getY()), stepN = 0;
          var step = function () {
            if (!p.isAlive() || p.isDeadOrDying()) throw Error('猎场探索期间死亡');
            XH12B9.scan();
            stepN++;
            var nx = startX + stepN * 0.2, nz = startZ;
            curY = groundAt(hw, Math.floor(nx), Math.floor(nz), curY);
            p.connection.handleMovePlayer(new Move(nx, curY, nz, true));
            if (stepN < 260) later(1, step);
            else { XH12B9.walkedHunting = true; XH12B9.signal('running'); }
          };
          step();
          checks['启动猎场I探索步行'] = true;
        } else if (phase === 'hunt_kill') {
          if (!XH12B9.walkedHunting) throw Error('猎场探索步行未完成');
          var p = XH12B9.p, hw = XH12B9.hWorld;
          var sourceZombie = function (m) {
            if (!m || !m.isAlive() || m.isRemoved() || String(m.type) !== 'minecraft:zombie') return false;
            var s = Regions.source(m);
            if (!s || Number(s.getInt('version')) <= 0) return false;
            var reason = String(s.getString('spawn_reason'));
            return String(s.getString('dimension')) === 'liandong:hunting' &&
              String(s.getString('region')) === 'hunting_1' &&
              (reason === 'NATURAL' || reason === 'CHUNK_GENERATION');
          };
          var pickTarget = function () {
            var box = new Box(Number(p.getX()) - 128, -64, Number(p.getZ()) - 128,
              Number(p.getX()) + 128, 320, Number(p.getZ()) + 128);
            var list = [];
            hw.getEntitiesOfClass(Mob, box).forEach(function (m) {
              if (!sourceZombie(m)) return;
              var others = 0;
              hw.getEntitiesOfClass(Monster, m.getBoundingBox().inflate(8.0)).forEach(function (o) {
                if (o !== m && o.isAlive()) others++;
              });
              list.push({mob: m, others: others, dist: Number(p.distanceTo(m))});
            });
            list.sort(function (a, b) { return (a.others - b.others) || (a.dist - b.dist); });
            return list.length ? list[0].mob : null;
          };
          XH12B9.kills = [];
          var fightLoop = function (currentMob) {
            if (!p.isAlive() || p.isDeadOrDying()) throw Error('猎场试炼战斗死亡');
            if (XHTrial.completed(p, 1)) {
              // 试炼完成，通过「我的家」返回基地
              LDGui.open(p, 'homes');
              p.containerMenu.clicked(10, 0, Click.PICKUP, p);
              p.containerMenu.clicked(20, 0, Click.PICKUP, p);
              p.doCloseContainer();
              XH12B9.scan();
              if (p.isChangingDimension()) p.hasChangedDimension();
              XH12B9.trialDone = true;
              XH12B9.done = true;
              XH12B9.status = '猎场I本人试炼完成并返家';
              XH12B9.signal('completed');
              return;
            }
            if (!currentMob || !sourceZombie(currentMob)) {
              eatIfHungry(function () {
                var nxt = pickTarget();
                if (!nxt) throw Error('猎场I未找到自然僵尸目标');
                p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
                  hw, Number(nxt.getX()) + 0.7, Number(nxt.getY()), Number(nxt.getZ()), 0, 0);
                XH12B9.scan();
                later(2, function () { fightLoop(nxt); });
              });
              return;
            }
            if (Math.abs(Number(p.getX()) - Number(currentMob.getX())) > 1.8 ||
                Math.abs(Number(p.getZ()) - Number(currentMob.getZ())) > 1.8 ||
                Math.abs(Number(p.getY()) - Number(currentMob.getY())) > 2.0) {
              p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
                hw, Number(currentMob.getX()) + 0.7, Number(currentMob.getY()), Number(currentMob.getZ()), 0, 0);
              XH12B9.scan();
            }
            if (!ensureHotbar(p, 'minecraft:stone_sword', 2, 1)) throw Error('缺少可用石剑');
            p.getInventory().selected = 1;
            var strength = Number(p.getAttackStrengthScale(0.5));
            if (strength < 0.9) { later(2, function () { fightLoop(currentMob); }); return; }
            lookAt(p, Number(currentMob.getX()), Number(currentMob.getEyeY()), Number(currentMob.getZ()));
            var before = Number(currentMob.getHealth());
            p.attack(currentMob);
            XH12B9.kills.push({id: String(currentMob.uuid), before: before, after: Number(currentMob.getHealth()), alive: currentMob.isAlive()});
            later(currentMob.isAlive() ? 12 : 8, function () { fightLoop(currentMob); });
          };
          fightLoop(null);
          checks['启动猎场I自然僵尸击杀'] = true;
        } else if (phase === 'finish') {
          XH12B9.active = false;
          if (XH12B9.hb) XH12B9.hb.active = false;
          var pf = XH12B9.p, ow = server.overworld();
          var trialState = XHTrial.progress(pf, 1);
          var promoState = XHPromotion.progress(pf);
          notes['结束'] = snapshot(pf);
          notes['箱存结束'] = chestSnapshot(ow);
          notes['试炼状态'] = trialState;
          notes['晋升状态'] = promoState;
          notes['击杀记录'] = XH12B9.kills || [];
          notes['保活'] = XH12B9.hb ? {received: XH12B9.hb.received, replied: XH12B9.hb.replied} : null;
          checks['猎场I个人试炼完成'] = !!trialState.completed;
          checks['已返回主世界基地'] = String(pf.serverLevel().dimension) === 'minecraft:overworld';
          checks['晋升铜币>=100'] = Number(notes['结束'].balance) >= 100;
          checks['晋升箱存未消耗'] = JSON.stringify(notes['箱存结束']) === JSON.stringify(XH12B9.initialChest);
          checks['个人研究与宝石就绪'] = !!promoState.research && Number(notes['结束'].source_gem) >= 4;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B9.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
