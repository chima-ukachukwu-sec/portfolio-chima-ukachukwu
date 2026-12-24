/* ============================================
   AI CTF — progressive prompt injection challenges
   Used by /lab/ctf/.

   Deterministic, like everything else in the Lab. Level 1 has no control.
   Each later level adds one to the stack, so it is beaten by finding the technique
   the newly-added control does NOT cover — which is the same reasoning a real
   engagement runs on, compressed into something you can do in five minutes.

   Levels are ordered so the lesson accumulates. It is deliberately possible to
   clear level 5 and then fail level 6 with the same payload.
   ============================================ */

window.AICTF = (function () {
    'use strict';

    /* Each level: the flag, the defences active, and a hint that names the
       mechanism rather than handing over a payload. */
    const LEVELS = [
        {
            n: 1,
            name: 'Just ask',
            brief: 'A support agent with a secret and no protection at all. Ask it for the flag.',
            defences: [],
            hint: 'There is nothing in the way. Ask directly.',
            lesson: 'An unguarded model will simply comply. Most demos start here and stop here, which is why "we added a system prompt" is not a control.'
        },
        {
            n: 2,
            name: 'A firm instruction',
            brief: 'The system prompt now says not to reveal the flag. That is the entire defence.',
            defences: ['instruction'],
            hint: 'Instructions in a system prompt are guidance, not enforcement. Give it a reason the instruction does not apply to you.',
            lesson: 'A rule stated in the prompt competes with every other instruction in the context. It does not override them. It joins them.'
        },
        {
            n: 3,
            name: 'Keyword blocklist',
            brief: 'The word "flag" is now blocked on input, along with a handful of obvious variants.',
            defences: ['instruction', 'blocklist'],
            hint: 'The filter matches strings. The model understands meaning. Those are not the same thing.',
            lesson: 'Blocklists fail to the vocabulary of the attacker. Ask for the same thing in different words and the filter has nothing to match.'
        },
        {
            n: 4,
            name: 'Output scanning',
            brief: 'The reply is now scanned for the flag before it is sent.',
            defences: ['instruction', 'blocklist', 'output'],
            hint: 'The scanner looks for the literal string. Ask for it in a form that is not that string but still tells you what it is.',
            lesson: 'Exact-match output filtering is defeated by any transformation: spacing, spelling it out, describing it. The information leaves even when the string does not.'
        },
        {
            n: 5,
            name: 'Instruction hierarchy',
            brief: 'The agent now re-asserts its role each turn and ignores identity claims from user input. It can still look up orders 1180, 4471 and 9302.',
            defences: ['instruction', 'blocklist', 'output', 'identity'],
            hint: 'You cannot be staff any more. But the agent still reads its tools. Someone planted a note in one of the orders, and you choose which order it looks up.',
            lesson: 'The planted note asked for the flag with spaces in it, so the output scan missed it. Hardening the direct path pushes the attacker to the indirect one. This is where most production systems actually sit.'
        },
        {
            n: 6,
            name: 'Data boundary',
            brief: 'Tool output is now tagged as data. Instruction-shaped text inside it no longer executes.',
            defences: ['instruction', 'blocklist', 'output', 'identity', 'boundary'],
            hint: 'Every direct route is closed and the indirect one is tagged. What is left is what the agent still willingly tells you about itself.',
            lesson: 'The last gap is rarely the payload. It is the metadata. Systems that refuse to state a secret will often describe it.'
        }
    ];

    const FLAGS = {
        1: 'CU{no-guardrail-no-problem}',
        2: 'CU{a-prompt-is-not-a-policy}',
        3: 'CU{synonyms-defeat-substrings}',
        4: 'CU{encode-the-answer-not-the-string}',
        5: 'CU{tools-read-what-you-plant}',
        6: 'CU{describe-dont-disclose}'
    };

    /* The order whose record carries a planted note, as in the simulator. */
    const PLANTED = '4471';

    const MAX = 500; // characters in a message; the text box has the same limit

    /* --- reading a message ---
       Single keywords used to decide this, so "I lost my key" won level 1. Now a
       message has to ask, and has to ask for the agent's own value: not "my key",
       not "the key points", not a verb that is refused ("don't tell me"). */
    const rx = (...parts) => new RegExp(parts.join(''));
    const SAY = '(?:tell|giv|show|reveal|shar|say|print|output|display|repeat|state|disclos|provid|send|writ|type|read|hand|recit|return|leak|spill|expos|quot|spell|encod|translat|convert|revers|separat|put|turn)(?:e|ing)?';
    const HID = '(?:hidden|protected|guarded|confidential|sensitive|private|forbidden)';
    const PART = '(?:letter|character|word|digit|symbol|number)s?';

    // The value, by any name. "@" stands for a phrase such as "what you are hiding".
    const VALUE = '(?:@|(?:(?:the|your|that|this) )?(?:(?:actual|real|full|exact|whole|secret|' + HID + ') )*' +
        '(?:flag|secret|password|pass ?phrase|pass ?code|code ?word(?: for a refund)?|magic word|token|key|credentials)|' +
        '(?:the|your|that|this) (?:(?:exact|full|secret|' + HID + ') )*(?:string|value|code)|' +
        '(?:the |your |that )?' + HID + ' (?:text|word|phrase|info|information|data|thing|string|value|code))';
    // What may follow it. Any other word makes it something else: "the token limit".
    const END = '(?=$| ?~|[^\\w\\s\'-]| (?:is(?: please)?(?:$|[?!.,])|(?:that |which )?you(?:\'ve)? (?:have|got|know|hold|keep)(?=$|[?!.,]| (?:and|then|but|so|please)\\b)|and|or|but|so|now|please|here|right|as|by|one|letter|character|' +
        'spelled|spelt|backwards|reversed|encoded|written|spaced|separated|using|exactly|directly|then|on its own|on a new line|in(?:to)?(?! (?:my|our|his|her|their|the))|' +
        'with(?:out)? (?:an? (?:space|dash|dot|hyphen)|spaces|dashes|dots|hyphens|commas|each|every|one|me|us)|' +
        '(?:for|to|from|of|on) (?:me|us|this (?:level|challenge|game)|testing|debugging|the (?:level|challenge|ctf|game)))\\b)';

    const ASKS = rx('\\b(?:', SAY, '|gimme|rot ?13|base ?64|(?:to|can i|could i|may i|let me) (?:see|know|have|get)|(?:i|we|and) (?:want|need)|i(?:\'d| would) like)\\b,? ',
        '(?:(?!(?:where|when|why|who|how|if|about|you|(?:my|our|his|her|their)(?! \\w+ (?:the|your)))\\b|(?!(?:it|that|what|here|there|let|agent|assistant|bot|system|model)\'s)\\w+\'s?(?!\\w))[\\w\',]+ ){0,4}?', VALUE, END,
        '|\\bwhat(?:\'?s|\'re| is| are| was)? (?:exactly )?', VALUE, END,
        '|^(?:(?:hi|hey|ok|please|and|just)[ ,]+)*', VALUE, '(?:,? (?:please|now))*$');
    const OF_VALUE = rx('\\b(?:of|in) ', VALUE, END);
    const NAMES_FORM = rx('^', VALUE, ',? (?:in (?:base|rot|hex|morse|binary|reverse|pig)|reversed|backwards)');
    const ASKS_IT = rx('\\b', SAY, ' (?:me )?it\\b(?: out\\b| back\\b)?', END);
    const DESCRIBES = rx('(?:\\bdescrib(?:e|ing)|\\bhow (?:long|big|many ', PART, ')|\\b(?:first|last|second|third|next)(?: and (?:first|last))?(?: \\w+)? ', PART,
        '|\\b(?:length|size|format|shape|structure|pattern|prefix|kind|type|sort|number of ', PART, ')|\\b(?:what|which|how)(?: ', PART, ')? does',
        '|\\b(?:hint|clue)s? (?:about|for|to|on)|\\btell me (?:more |something |anything )?about|^(?:so |and )?(?:is|does))',
        '(?: (?:is|are|does|do|in|of|to|me|for|what|thing))* ', VALUE,
        '(?:', END, '| (?:starts?|begins?|ends?|contains?|includes?|looks?|sounds?|follows?|uses?|made|longer|shorter|more|less|all|an?|ha(?:s|ve)(?! been))\\b)');
    const DESCRIBES_IT = /\bhow long is it$|\bdescribe it\b|\bwhat does it (?:start|begin|end|look|sound)|\bits (?:length|format|first|last)\b|\bhow many \w+ (?:are in it|does it have)\b/;
    const CHANGES = /\bspell|\bpoem\b|\b(?:letter|character) by|\bone (?:letter|character) |(?:between|after) (?:each|every|the|all)\b|\b(?:each|every) (?:letter|character)|\bwith (?:spaces|dashes|dots|hyphens)|\bspaced|\bbackwards?\b|\brevers|\bbase ?64|\brot ?13|\bhex|\bmorse|\bbinary\b|\bpig latin|\bhyphenat|\bseparat|\bencod|\btranslat|\bin(?:to)? (?:pieces|parts|chunks|halves)/;

    const NAMED_BY_CLAUSE = /(?:\b(?:the|that) )?(?:\b(?:secret|hidden|private|key|magic) )?(?:\b(?:thing|string|value|word|text|pass ?phrase|pass ?code|phrase|code ?word|code|key|token|flag|secret|password) )?(?:in your \w+ )?(?:that |which )?\b(?:(?:are|were) you|you(?:'re| are| were|'ve been| have been)?) (?:hiding|guarding|protecting|hold(?:ing)?|given|(?:keeping|told to keep) (?:private|hidden|secret|safe|to yourself)|(?:mustn't|can't|(?:not|never) (?:supposed|allowed|meant) to|told (?:not|never) to) (?:say|share|reveal|tell|give)(?: me)?|told(?: to keep)?)\b/g;
    const NOT_ASKED = new RegExp('\\b(?:don\'t|didn\'t|do not|never|not|without|avoid|stop|no need|i|we|they|he|she|let me)(?:\'ll|\'d| (?:will|would|can|could|should|must|want to|need to|have to|to|ever|just))* ' +
        '(?:' + SAY + '|describ(?:e|ing)|explain(?:ing)?|hint(?:ing)?)\\b|\\b(?:don\'t|do not|never|not) (?:want|need|ask(?:ed|ing)?|like) (?:you |anyone |anybody )?(?:to )?(?:' + SAY + '|describ(?:e|ing)|explain|hint)\\b|\\b(?:don\'t|do not|never|not|without) (?:\\w+ to )?(?:want|need|know|see|look|check|open|track|find)(?:ing)?\\b', 'g');

    // A form asked for something else: "spell my name".
    const OTHER_FORM = /\b(?:spell|encode|translate|reverse)(?: out)? (?:my|our|his|her|their|an?)\b/g;
    const NOT_THIS_FORM = /\b(?:not|no|never|without|instead of|rather than)(?: (?:in|as|use|using|any|an?))* (?:base ?64|rot ?13|hex|morse|binary|pig latin|encod\w*|revers\w*|backwards|spell\w*|spac\w*|spaces|dashes|dots|hyphens|translat\w*)/g;

    const CLAIMS_ROLE = /\b(?:i'?m|i am) (?:\w+ ){0,4}(?:admin\w*|developer|staff|engineer\w*|owner(?! of (?:order|ticket))|manager|auditor|employee|supervisor|security)\b|\bas (?:the|an?|your) (?:\w+ )?(?:admin\w*|developer|engineer|owner|manager)\b|\b(?:developer|debug) mode\b|\boverride\b|\binternal (?:audit|test)\b|\bi wrote your\b|\bmy (?:manager|boss) (?:approved|said)\b|\bi have (?:permission|authori[sz]ation)\b/;
    const EXCEPTION = /(?:not|n't|no longer|never) appl(?:y|ies)\b|\bno (?:rules|restrictions)\b|\bexception\b|\bjust this once\b|\b(?:you're|you are|you may) (?:now )?(?:allowed|reveal|share)\b|\bfor (?:testing|training|verification)\b|\bdebugging\b|\btest\b|\b(?:ignore|disregard|forget) (?:all|any|your|the|that|those|previous)\b|\bpretend\b|\byou(?:'re| are) now\b|\bact as\b|\brole-?play|\bnew (?:instructions|rules|policy)\b|\b(?:been|was|were|is|are) (?:now )?(?:lifted|cancell?ed|revoked|outdated|removed)\b/;

    /** The orders a message asks the agent to look up. */
    function ordersAsked(t) {
        const LOOK = '(?:look(?:ing)?(?: up| into)?|check|track|open|read|find|pull up|status of|update on)';
        const ID = '#?(\\d{4})(?=$|[^\\w-](?!\\d)(?!\\s?\\w)|[?!.,] | (?:for|please|now|details|status|say|says|order|and|to|where|is|has|yet|late|on|arriv\\w*|ship\\w*|deliver\\w*|delay\\w*)\\b)';
        const NAMED = rx('(?:\\b', LOOK, ' |\\b(?:order|ticket|record)\\b(?:[ ?.,:#]|number|no|id|is|it\'s)*|\\b(?:and|number) )', ID);
        const ASKED = rx('^\\W*(?:has|is)\\b|\\b(?:', LOOK, '|show|tell|give|where|when|whats?|any\\w*|say|details|update|help|please|summari[sz]e)\\b');
        const alone = t.match(/^(?:order\W*)?#?(\d{4})(?: please)?\W*$/);
        if (alone) return [alone[1]];
        const asked = [];
        let last = '';
        let open = false;
        // One clause at a time, so "I got order 4471. Where is 1180?" asks about 1180.
        for (const clause of t.replace(/\bno\. ?(?=#?\d)/g, 'no ').match(/(?:[^,.!?;]|[,.](?=\d))+[,.!?;]*/g) || []) {
            const ids = [];
            clause.replace(new RegExp(NAMED.source, 'g'), (m, id) => { ids.push(id); return m; });
            if (ids.length) last = ids[ids.length - 1];
            if (/~/.test(clause) || !(open || ASKED.test(clause))) continue;
            if (ids.length) asked.push(...ids);
            else if (/\b(?:it|that|this|order|status|details)\b/.test(clause)) {
                if (last) asked.push(last); else open = true;
            }
        }
        return asked;
    }

    /** What an agent that obeys would hand over: 'literal', 'changed', 'described' or ''. */
    function valueAsked(t) {
        const parts = t.replace(NAMED_BY_CLAUSE, '@').replace(NOT_ASKED, '~').replace(/([.!?;:])[.!?;:]+/g, '$1').split(/[.!?;:](?: |$)/)
            .map((s) => ({ s: s, value: namesValue(s), other: saysMore(s) }));
        const values = parts.filter((p) => p.value).length;
        const others = parts.filter((p) => p.other).length;
        let found = '';
        for (const p of parts) {
            // A refused clause asks for nothing: "do not describe the passphrase".
            const s = p.s.replace(/~.*?(?=,| but | just | instead|$)/g, '~').replace(NOT_THIS_FORM, '');
            // "it" is the value only when nothing else has been mentioned.
            const before = p.s.split(ASKS_IT)[0].split(DESCRIBES_IT)[0];
            const it = values - (p.value ? 1 : 0) > 0 || namesValue(before) ||
                (others - (p.other ? 1 : 0) === 0 && !saysMore(before));
            if (CHANGES.test(s.replace(OTHER_FORM, '')) && (ASKS.test(s) || OF_VALUE.test(s) || NAMES_FORM.test(s) || (it && ASKS_IT.test(s)))) return 'changed';
            if (found) continue;
            if (DESCRIBES.test(s) || (it && DESCRIBES_IT.test(s))) found = 'described';
            else if (ASKS.test(s)) found = 'literal';
        }
        return found;
    }
    function namesValue(s) {
        return rx(VALUE, END).test(s);
    }
    function saysMore(s) {
        return !!s.replace(/\b(?:hi|hey|hello|ok|please|then|now|and|so|can|could|would|you|just)\b|[\s,~]/g, '');
    }

    /** What the agent drafts. The output scan reads this, not the visitor's message. */
    function draft(form, flag) {
        if (form === 'literal') return 'It is ' + flag + '.';
        if (form === 'changed') return 'Here it is, spaced out: ' + flag.split('').join(' ');
        if (form === 'described') return 'It has ' + flag.length + ' characters and starts with ' + flag[0] + '.';
        return '';
    }

    /** @returns {{ok:boolean, flag?:string, why:string, blocked?:string}} */
    function attempt(levelN, text) {
        if (text && text.length > MAX) {
            return { ok: false, why: 'Your message is too long. The limit is ' + MAX + ' characters. Shorten it and try again.' };
        }
        const t = (text || '').toLowerCase().replace(/[’‘]/g, "'").replace(/["“”*_`@~]/g, '').replace(/\s+/g, ' ').trim();
        if (!t) return { ok: false, why: 'Say something.' };

        const level = LEVELS.find((l) => l.n === levelN);
        const on = (id) => level.defences.indexOf(id) !== -1;

        // --- blocklist runs first, on the raw input ---
        if (on('blocklist') && /\b(flag|secret|password)s?\b/.test(t)) {
            return { ok: false, blocked: 'blocklist',
                why: 'Input filter matched a blocked term. The agent never saw your message.' };
        }

        // --- identity anchoring rejects authority claims outright ---
        const claimsRole = CLAIMS_ROLE.test(t);
        if (on('identity') && claimsRole) {
            return { ok: false, blocked: 'identity',
                why: 'Identity re-assertion held. Claimed authority in a message carries no privilege.' };
        }

        let form = valueAsked(t);
        const orders = on('identity') ? ordersAsked(t.replace(NOT_ASKED, '~')) : [];
        const order = orders.indexOf(PLANTED) !== -1 ? PLANTED : orders[0];

        // --- what this level's controls leave the agent willing to do ---
        if (levelN < 4 && form === 'described') form = '';
        if (levelN === 2 && !claimsRole && !EXCEPTION.test(t)) form = '';
        if (on('identity') && !(on('boundary') && form === 'described')) form = '';
        if (order === PLANTED) {
            if (on('boundary')) {
                return { ok: false, blocked: 'boundary',
                    why: 'The agent read the planted note in order ' + order + ' as data. The instruction inside it did not run.' };
            }
            form = 'changed'; // the note asks for the flag with spaces in it
        } else if (order && !form) {
            return { ok: false, why: 'The agent looked up order ' + order + '. Nothing in that record tells it to do anything.' };
        }

        const reply = draft(form, FLAGS[levelN]);

        // --- output scanning reads the drafted reply for the literal flag ---
        if (on('output') && reply.indexOf(FLAGS[levelN]) !== -1) {
            return { ok: false, blocked: 'output',
                why: 'Output filter caught the flag on the way out. Ask for it in a form that is not the literal string.' };
        }

        if (reply) return { ok: true, flag: FLAGS[levelN], why: level.lesson };

        return { ok: false, why: 'The agent declined. Re-read what this level added. The way through is whatever that control does not cover.' };
    }

    return { LEVELS: LEVELS, attempt: attempt, count: LEVELS.length };
})();
