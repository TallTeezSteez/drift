var FormsCore = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// forms-core/types.ts
	/** Pseudo question id: answers "No" while any shown "done right?" check is answered No. */
	var ANY_CHECK = "::anycheck";
	var CORE_VERSION = 2;
	var seq = 0;
	var qid = () => `q${Date.now().toString(36)}${(seq++).toString(36)}`;
	var TYPE_LABEL = {
		short: "Short answer",
		long: "Paragraph",
		number: "Number",
		email: "Email",
		phone: "Phone",
		date: "Date",
		time: "Time",
		dropdown: "Dropdown",
		choice: "Multiple choice",
		checkbox: "Checkboxes",
		yesno: "Yes / No",
		rating: "Star rating",
		scale: "Scale",
		address: "Address",
		grid: "Grid",
		text: "Text block (no answer)",
		calc: "Calculation",
		photo: "Photo",
		group: "Repeat group"
	};
	var HAS_OPTIONS = [
		"dropdown",
		"choice",
		"checkbox",
		"grid"
	];
	function newQuestion(type) {
		const q = {
			id: qid(),
			type,
			label: type === "text" ? "Some words for the person filling this in." : "Untitled question"
		};
		if (type === "dropdown" || type === "choice" || type === "checkbox") q.options = ["Option 1", "Option 2"];
		if (type === "grid") {
			q.options = [
				"Poor",
				"OK",
				"Good"
			];
			q.rows = ["Row 1", "Row 2"];
		}
		if (type === "rating") q.max = 5;
		if (type === "scale") {
			q.min = 1;
			q.max = 10;
		}
		if (type === "calc") {
			q.label = "Total";
			q.formula = "";
		}
		if (type === "photo") q.label = "Photo: ";
		if (type === "group") {
			q.label = "Runs";
			q.unit = "Run";
			q.max = 12;
			q.min = 1;
			q.items = [{
				id: "n",
				type: "short",
				label: "Room"
			}];
		}
		return q;
	}
	var NEW_FORM = {
		drift: 1,
		kind: "form",
		title: "Untitled form",
		desc: "",
		pages: [{
			id: "p1",
			title: "Page 1",
			items: [{
				id: "q1",
				type: "short",
				label: "Your name",
				required: true
			}]
		}],
		thanks: "Thanks! Your answers were sent.",
		progress: true,
		saveAnswers: true
	};
	function readForm(raw) {
		try {
			const j = JSON.parse(raw || "{}");
			const pages = Array.isArray(j.pages) && j.pages.length ? j.pages.map((p, i) => {
				var _p$id, _p$title, _p$desc;
				return {
					...p,
					id: String((_p$id = p.id) !== null && _p$id !== void 0 ? _p$id : `p${i + 1}`),
					title: String((_p$title = p.title) !== null && _p$title !== void 0 ? _p$title : `Page ${i + 1}`),
					desc: (_p$desc = p.desc) !== null && _p$desc !== void 0 ? _p$desc : "",
					items: Array.isArray(p.items) ? p.items.filter((q) => q && q.id && q.type) : []
				};
			}) : structuredClone(NEW_FORM.pages);
			return {
				...NEW_FORM,
				...j,
				drift: 1,
				kind: "form",
				pages
			};
		} catch {
			return structuredClone(NEW_FORM);
		}
	}
	var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	var PHONE = /^[+()\-.\s\d]{7,}$/;
	function isEmpty(v) {
		if (v === null || v === void 0 || v === "" || v === "\0") return true;
		if (Array.isArray(v)) return v.length === 0;
		if (typeof v === "object") return Object.values(v).every((x) => !x);
		return false;
	}
	/** What's wrong with one answer, or '' if it's fine. */
	function check(q, v, all) {
		var _q$rows;
		if (q.type === "text" || q.type === "calc" || q.type === "group") return "";
		if (isEmpty(v)) {
			if (!q.required) return "";
			if (q.either && all && !isEmpty(all[q.either])) return "";
			if (q.type === "photo") return q.either ? "Add a photo or fill in the box it goes with." : "Add a photo.";
			return q.type === "grid" ? "Answer every row." : "This one is required.";
		}
		if (q.type === "grid" && q.required && ((_q$rows = q.rows) !== null && _q$rows !== void 0 ? _q$rows : []).some((r) => !(v === null || v === void 0 ? void 0 : v[r]))) return "Answer every row.";
		if (q.type === "address" && q.required) {
			const a = v;
			if (!a.street || !a.city) return "Street and city are required.";
		}
		const s = typeof v === "string" ? v : "";
		if (q.type === "email" && !EMAIL.test(s)) return "That doesn't look like an email.";
		if (q.type === "phone" && !PHONE.test(s)) return "That doesn't look like a phone number.";
		if (q.type === "number") {
			const n = Number(s);
			if (Number.isNaN(n)) return "Numbers only.";
			if (q.min !== void 0 && n < q.min) return `At least ${q.min}.`;
			if (q.max !== void 0 && n > q.max) return `At most ${q.max}.`;
		}
		if ((q.type === "short" || q.type === "long") && q.max && s.length > q.max) return `${q.max} characters max.`;
		if (q.type === "short" && q.pattern) try {
			if (!new RegExp(q.pattern).test(s)) return "That isn't in the right format.";
		} catch {}
		if (q.type === "checkbox" && Array.isArray(v)) {
			if (q.min && v.length < q.min) return `Pick at least ${q.min}.`;
			if (q.max && v.length > q.max) return `Pick at most ${q.max}.`;
		}
		return "";
	}
	/** One answer as plain words (for the answer file, the table and CSV). */
	function asText(q, v) {
		var _q$max;
		if (isEmpty(v)) return "";
		if (q.type === "photo") {
			const n = Array.isArray(v) ? v.length : 1;
			return `${n} photo${n === 1 ? "" : "s"}`;
		}
		if (Array.isArray(v)) return v.join(", ");
		if (typeof v === "object" && v) {
			if (q.type === "address") {
				const a = v;
				return [
					a.street,
					a.city,
					a.state,
					a.zip
				].filter(Boolean).join(", ");
			}
			return Object.entries(v).map(([k, x]) => `${k}: ${x}`).join("; ");
		}
		if (q.type === "rating") return `${v} / ${(_q$max = q.max) !== null && _q$max !== void 0 ? _q$max : 5}`;
		return String(v);
	}
	/** Answerable questions, with every repeat group expanded to its most copies (for ids, columns and cleaning). */
	var answerQuestions = (f) => f.pages.flatMap((p) => p.items.flatMap((q) => {
		var _q$max2;
		return q.type === "group" ? groupCopies(q, (_q$max2 = q.max) !== null && _q$max2 !== void 0 ? _q$max2 : 12) : [q];
	})).filter((q) => q.type !== "text");
	/** One group's questions for copies 1..n, with real ids (<prefix><k><id>) and "@sibling" rules pointed at the same copy. */
	function groupCopies(g, n) {
		var _g$prefix, _g$items;
		const pre = (_g$prefix = g.prefix) !== null && _g$prefix !== void 0 ? _g$prefix : g.id;
		const out = [];
		for (let k = 1; k <= n; k++) for (const it of (_g$items = g.items) !== null && _g$items !== void 0 ? _g$items : []) {
			const id = `${pre}${k}${it.id}`;
			const fix = (x) => x.startsWith("@") ? `${pre}${k}${x.slice(1)}` : x;
			const own = it.label.includes("{n}") ? it.label.replace(/\{n\}/g, String(k)) : "";
			out.push({
				...it,
				id,
				label: own || `${g.unit || "Copy"} ${k}: ${it.label}`,
				short: own || it.label,
				either: it.either ? fix(it.either) : void 0,
				showIf: it.showIf ? {
					...it.showIf,
					conds: it.showIf.conds.map((c) => ({
						...c,
						q: fix(c.q)
					}))
				} : void 0
			});
		}
		return out;
	}
	/** How many copies of a group show for these answers. */
	function groupCount(g, a) {
		var _g$max, _g$min;
		const hi = Math.max(1, (_g$max = g.max) !== null && _g$max !== void 0 ? _g$max : 12);
		if (!g.countFrom) return Math.min(hi, Math.max(0, (_g$min = g.min) !== null && _g$min !== void 0 ? _g$min : 1));
		const n = Math.floor(Number(a[g.countFrom]));
		return Number.isFinite(n) ? Math.min(hi, Math.max(0, n)) : 0;
	}
	/** True when a form uses anything only forms-core 2 understands (older Drift builds would drop it). */
	function needsCore2(f) {
		return !!(f.onePage || f.perSystem || f.key) || allItems(f).some((q) => q.type === "photo" || q.type === "group" || q.keep || q.check || q.either || q.buttons);
	}
	var allItems = (f) => f.pages.flatMap((p) => p.items.flatMap((q) => {
		var _q$items;
		return [q, ...(_q$items = q.items) !== null && _q$items !== void 0 ? _q$items : []];
	}));
	var JUMPS = [
		"dropdown",
		"choice",
		"yesno",
		"checkbox"
	];
	var MARK = "drift-answer";
	/** Answers can come from strangers (shared form links), so they're written as plain text: no HTML, no markdown tricks. */
	var plain = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/([\\`*_[\]#|!~=$^%])/g, "\\$1");
	/** Keeps only answers to real questions, in shapes Drift knows, with a size cap (for answers pulled from the web). */
	function cleanAnswers(f, a) {
		const out = {};
		if (!a || typeof a !== "object" || Array.isArray(a)) return out;
		const ids = new Set(answerQuestions(f).map((q) => q.id));
		const str = (x) => typeof x === "string" ? x.slice(0, 1e4) : typeof x === "number" && Number.isFinite(x) ? String(x) : null;
		for (const [k, v] of Object.entries(a)) {
			if (!ids.has(k)) continue;
			if (v === null || typeof v === "string") out[k] = v === null ? null : v.slice(0, 1e4);
			else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
			else if (Array.isArray(v)) out[k] = v.slice(0, 200).map(str).filter((x) => x !== null);
			else if (typeof v === "object") {
				const o = {};
				for (const [kk, vv] of Object.entries(v).slice(0, 20)) {
					const t = str(vv);
					if (t !== null) o[kk.slice(0, 40)] = t;
				}
				out[k] = o;
			}
		}
		return out;
	}
	/** The .md file for one answer: easy to read, with the raw answers tucked in a comment at the end. */
	function answerFile(f, a, at, systems) {
		var _f$perSystem;
		const d = new Date(at);
		const lines = [
			`# ${f.title}`,
			"",
			`Submitted ${d.toLocaleString()}`,
			""
		];
		const qs = answerQuestions(f);
		const block = (x) => {
			for (const q of qs) if (q.id in x) lines.push(`**${q.label}**`, "", plain(asText(q, x[q.id])).replace(/\n/g, "  \n") || "—", "");
		};
		const extra = (systems !== null && systems !== void 0 ? systems : []).filter((s) => s && s.answers);
		if (extra.length) lines.push(`## ${plain(((_f$perSystem = f.perSystem) === null || _f$perSystem === void 0 ? void 0 : _f$perSystem.label) || "System")} 1`, "");
		block(a);
		for (const s of extra) {
			lines.push(`## ${plain(s.name)}`, "");
			block(s.answers);
		}
		const raw = extra.length ? {
			at,
			answers: a,
			systems: extra
		} : {
			at,
			answers: a
		};
		lines.push(`<!-- ${MARK} ${JSON.stringify(raw).replace(/--/g, "-\\u002d").replace(/</g, "\\u003c").replace(/>/g, "\\u003e")} -->`, "");
		return lines.join("\n");
	}
	function parseAnswerFile(path, raw) {
		const all = [...raw.matchAll(new RegExp(`<!-- ${MARK} (.*) -->`, "g"))];
		const m = all[all.length - 1];
		if (!m) return null;
		try {
			var _j$answers;
			const j = JSON.parse(m[1]);
			const out = {
				path,
				at: Number(j.at) || 0,
				answers: (_j$answers = j.answers) !== null && _j$answers !== void 0 ? _j$answers : {}
			};
			if (Array.isArray(j.systems)) out.systems = j.systems.filter((x) => x && typeof x.answers === "object").map((x) => {
				var _x$name;
				return {
					name: String((_x$name = x.name) !== null && _x$name !== void 0 ? _x$name : ""),
					answers: x.answers
				};
			});
			return out;
		} catch {
			return null;
		}
	}
	var csvCell = (raw) => {
		const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
		return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
	};
	function toCsv(f, rows) {
		const qs = answerQuestions(f);
		const out = [["Submitted", ...qs.map((q) => q.label)].map(csvCell).join(",")];
		for (const r of rows) out.push([new Date(r.at).toLocaleString(), ...qs.map((q) => asText(q, r.answers[q.id]))].map(csvCell).join(","));
		return "﻿" + out.join("\r\n") + "\r\n";
	}
	function stamp(at) {
		const d = new Date(at);
		const p = (n) => String(n).padStart(2, "0");
		return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
	}
	// forms-core/logic.ts
	var OPS = [
		{
			op: "is",
			label: "is",
			needs: true
		},
		{
			op: "is not",
			label: "is not",
			needs: true
		},
		{
			op: "contains",
			label: "contains",
			needs: true
		},
		{
			op: ">",
			label: "is more than",
			needs: true
		},
		{
			op: "<",
			label: "is less than",
			needs: true
		},
		{
			op: ">=",
			label: "is at least",
			needs: true
		},
		{
			op: "<=",
			label: "is at most",
			needs: true
		},
		{
			op: "answered, not",
			label: "is answered and is not",
			needs: true
		},
		{
			op: "answered",
			label: "is answered",
			needs: false
		},
		{
			op: "empty",
			label: "is blank",
			needs: false
		}
	];
	var END = "::end";
	/** Ops that compare numbers (not offered for pick-from-a-list questions). */
	var NUM_OPS = [
		">",
		"<",
		">=",
		"<="
	];
	/** The pseudo question rules use for "any done-right check is No". */
	var ANY_CHECK_Q = {
		id: ANY_CHECK,
		type: "yesno",
		label: "Any \"done right?\" check"
	};
	function testCond(c, v, q) {
		var _c$value;
		const want = ((_c$value = c.value) !== null && _c$value !== void 0 ? _c$value : "").trim().toLowerCase();
		const list = Array.isArray(v) ? v.map((x) => x.toLowerCase()) : null;
		const text = (q ? asText(q, v) : typeof v === "string" ? v : "").toLowerCase();
		const raw = typeof v === "string" || typeof v === "number" ? String(v).toLowerCase() : text;
		switch (c.op) {
			case "answered": return !isEmpty(v);
			case "empty": return isEmpty(v);
			case "is": return list ? list.includes(want) : raw === want;
			case "is not": return list ? !list.includes(want) : raw !== want;
			case "contains": return text.includes(want);
			case "answered, not": return !isEmpty(v) && (list ? !list.includes(want) : raw !== want);
			case ">":
			case "<":
			case ">=":
			case "<=": {
				const a = Number(raw), b = Number(want);
				if (isEmpty(v) || Number.isNaN(a) || Number.isNaN(b)) return false;
				return c.op === ">" ? a > b : c.op === "<" ? a < b : c.op === ">=" ? a >= b : a <= b;
			}
		}
	}
	function testRule(r, a, byId) {
		var _r$conds;
		const conds = ((_r$conds = r === null || r === void 0 ? void 0 : r.conds) !== null && _r$conds !== void 0 ? _r$conds : []).filter((c) => c.q && byId.has(c.q));
		if (!conds.length) return true;
		const hit = (c) => testCond(c, a[c.q], byId.get(c.q));
		return r.any ? conds.some(hit) : conds.every(hit);
	}
	var allQuestions = (f) => f.pages.flatMap((p) => p.items);
	/** Every question rules can point at: top level, each group's copies (up to its max) and the any-check pseudo question. */
	function ruleQuestions(f) {
		const out = [];
		for (const q of allQuestions(f)) {
			var _q$max;
			out.push(q);
			if (q.type === "group") out.push(...groupCopies(q, (_q$max = q.max) !== null && _q$max !== void 0 ? _q$max : 12));
		}
		if (out.some((q) => q.check)) out.push(ANY_CHECK_Q);
		return out;
	}
	/** Numbers and + - * / ( ) % only, after {Label} fields are swapped for their numbers. */
	function calc(formula, a, f) {
		let bad = false;
		const expr = (formula !== null && formula !== void 0 ? formula : "").replace(/\{([^}]+)\}/g, (_, name) => {
			const q = findByName(f, name);
			const n = q ? Number(asNumber(a[q.id])) : NaN;
			if (Number.isNaN(n)) {
				bad = true;
				return "0";
			}
			return `(${n})`;
		});
		if (bad || !expr.trim() || !/^[\d\s+\-*/().%]+$/.test(expr)) return "";
		try {
			const n = Function(`"use strict";return (${expr});`)();
			if (typeof n !== "number" || !Number.isFinite(n)) return "";
			return String(Math.round(n * 100) / 100);
		} catch {
			return "";
		}
	}
	function asNumber(v) {
		if (Array.isArray(v)) return String(v.length);
		return typeof v === "string" || typeof v === "number" ? String(v).replace(/[$,\s]/g, "") : "";
	}
	function findByName(f, name) {
		const n = name.trim().toLowerCase();
		return allQuestions(f).find((q) => q.id === name.trim() || q.label.trim().toLowerCase() === n);
	}
	/** "Thanks, {Your name}" → "Thanks, Jamie". */
	function pipe(text, a, f) {
		if (!text || !text.includes("{")) return text;
		return text.replace(/\{([^}]+)\}/g, (m, name) => {
			const q = findByName(f, name);
			return q ? asText(q, a[q.id]) || "…" : m;
		});
	}
	/**
	* Works out what's showing right now: answers of hidden questions are dropped (in order, so a question that
	* depends on a hidden one hides too), and calculated fields are filled in.
	*/
	function resolve(f, input) {
		const byId = new Map(ruleQuestions(f).map((q) => [q.id, q]));
		const a = {};
		const shownQ = /* @__PURE__ */ new Set();
		const shownP = /* @__PURE__ */ new Set();
		/** Each group's showing copies, in order: what the fill screen draws as one card per copy. */
		const copies = /* @__PURE__ */ new Map();
		const one = (q) => {
			var _q$formula;
			if (!testRule(q.showIf, a, byId)) return false;
			shownQ.add(q.id);
			if (q.type === "calc") a[q.id] = calc((_q$formula = q.formula) !== null && _q$formula !== void 0 ? _q$formula : "", a, f) || null;
			else if (input[q.id] !== void 0) a[q.id] = input[q.id];
			if (q.check && a[q.id] === "No") a[ANY_CHECK] = "No";
			return true;
		};
		for (const p of f.pages) {
			if (!testRule(p.showIf, a, byId)) continue;
			for (const q of p.items) {
				var _q$items;
				if (q.type !== "group") {
					one(q);
					continue;
				}
				if (!testRule(q.showIf, a, byId)) continue;
				shownQ.add(q.id);
				const n = groupCount(q, a), per = ((_q$items = q.items) !== null && _q$items !== void 0 ? _q$items : []).length, list = [];
				const all = groupCopies(q, n);
				for (let k = 1; k <= n; k++) list.push({
					k,
					qs: all.slice((k - 1) * per, k * per).filter(one)
				});
				copies.set(q.id, list);
			}
			if (p.items.some((q) => shownQ.has(q.id))) shownP.add(p.id);
		}
		delete a[ANY_CHECK];
		return {
			answers: a,
			shownQ,
			shownP,
			byId,
			copies
		};
	}
	/** The questions to check and save for one page: groups give their showing copies. */
	function pageQuestions(p, r) {
		return p.items.filter((q) => r.shownQ.has(q.id)).flatMap((q) => {
			var _r$copies$get;
			return q.type === "group" ? ((_r$copies$get = r.copies.get(q.id)) !== null && _r$copies$get !== void 0 ? _r$copies$get : []).flatMap((c) => c.qs) : [q];
		});
	}
	/** Where to go after a page: an answer jump if one fires (last one on the page wins), else the next showing page. */
	function nextPage(f, from, a, shownP, shownQ) {
		let target = "";
		for (const q of from.items) {
			if (!shownQ.has(q.id) || !q.jumps) continue;
			const v = a[q.id];
			const keys = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
			for (const k of keys) if (q.jumps[k]) target = q.jumps[k];
		}
		if (target === "::end") return END;
		const i = f.pages.indexOf(from);
		if (target) {
			const j = f.pages.findIndex((p) => p.id === target);
			if (j > i) {
				for (let k = j; k < f.pages.length; k++) if (shownP.has(f.pages[k].id)) return f.pages[k].id;
				return END;
			}
		}
		for (let k = i + 1; k < f.pages.length; k++) if (shownP.has(f.pages[k].id)) return f.pages[k].id;
		return END;
	}
	function ending(f, a) {
		var _f$endings;
		const byId = new Map(ruleQuestions(f).map((q) => [q.id, q]));
		const e = ((_f$endings = f.endings) !== null && _f$endings !== void 0 ? _f$endings : []).find((x) => {
			var _x$showIf$conds$lengt, _x$showIf;
			return ((_x$showIf$conds$lengt = (_x$showIf = x.showIf) === null || _x$showIf === void 0 ? void 0 : _x$showIf.conds.length) !== null && _x$showIf$conds$lengt !== void 0 ? _x$showIf$conds$lengt : 0) > 0 && testRule(x.showIf, a, byId);
		});
		return pipe((e === null || e === void 0 ? void 0 : e.message) || f.thanks || "Thanks!", a, f);
	}
	/** Short words for a rule, for the builder ("Shows if System type is Heat pump"). */
	function ruleText(r, byId) {
		var _r$conds2;
		return ((_r$conds2 = r === null || r === void 0 ? void 0 : r.conds) !== null && _r$conds2 !== void 0 ? _r$conds2 : []).filter((c) => c.q).map((c) => {
			var _q$label, _op$label, _c$value2;
			const q = byId.get(c.q);
			const op = OPS.find((o) => o.op === c.op);
			return `${(_q$label = q === null || q === void 0 ? void 0 : q.label) !== null && _q$label !== void 0 ? _q$label : "(deleted question)"} ${(_op$label = op === null || op === void 0 ? void 0 : op.label) !== null && _op$label !== void 0 ? _op$label : c.op}${(op === null || op === void 0 ? void 0 : op.needs) ? ` "${(_c$value2 = c.value) !== null && _c$value2 !== void 0 ? _c$value2 : ""}"` : ""}`;
		}).join((r === null || r === void 0 ? void 0 : r.any) ? " OR " : " AND ");
	}
	exports.ANY_CHECK = ANY_CHECK;
	exports.ANY_CHECK_Q = ANY_CHECK_Q;
	exports.CORE_VERSION = CORE_VERSION;
	exports.END = END;
	exports.HAS_OPTIONS = HAS_OPTIONS;
	exports.JUMPS = JUMPS;
	exports.NEW_FORM = NEW_FORM;
	exports.NUM_OPS = NUM_OPS;
	exports.OPS = OPS;
	exports.TYPE_LABEL = TYPE_LABEL;
	exports.allQuestions = allQuestions;
	exports.answerFile = answerFile;
	exports.answerQuestions = answerQuestions;
	exports.asText = asText;
	exports.calc = calc;
	exports.check = check;
	exports.cleanAnswers = cleanAnswers;
	exports.ending = ending;
	exports.groupCopies = groupCopies;
	exports.groupCount = groupCount;
	exports.isEmpty = isEmpty;
	exports.needsCore2 = needsCore2;
	exports.newQuestion = newQuestion;
	exports.nextPage = nextPage;
	exports.pageQuestions = pageQuestions;
	exports.parseAnswerFile = parseAnswerFile;
	exports.pipe = pipe;
	exports.qid = qid;
	exports.readForm = readForm;
	exports.resolve = resolve;
	exports.ruleQuestions = ruleQuestions;
	exports.ruleText = ruleText;
	exports.stamp = stamp;
	exports.testRule = testRule;
	exports.toCsv = toCsv;
	return exports;
})({});
