// One worker: does the fights it is handed and sends the numbers back.
importScripts('sim.js', 'coach.js');
onmessage = e => { const { id, kind, job } = e.data; postMessage({ id, out: Coach[kind](job) }); };
