/* ==========================================================================
   Nadia - The Love Edition : message library
   Three kinds:
     little    - small reminders that drift in during play (7-12s)
     special   - after real achievements (15-20s)
     heartfelt - longer letters, full screen, can be kept and re-read
   `rare: true` marks rare discoveries: they only turn up now and then.
   Edit freely: ids must stay unique, nothing else depends on the text.
   ========================================================================== */
(function (global) {
  'use strict';

  var LITTLE = [
    "In case today hasn't reminded you enough, you are incredibly special to me.",
    "You never have to compete for your place in my heart. You already have it.",
    "I hope you never forget how much goodness you bring into my life.",
    "Even on your difficult days, you remain someone worth celebrating.",
    "I wish you could see yourself through my eyes, just for a moment.",
    "You deserve a love that makes you feel safe, appreciated and understood.",
    "There are a thousand little things about you that I hope I never stop noticing.",
    "No matter how challenging the level gets, you are never someone I take for granted.",
    "If I could choose someone to make countless memories with, I'd still choose you.",
    "Just a little reminder: you are loved, appreciated and thought about more often than you realise.",
    "You make ordinary days feel like they were worth waking up for.",
    "Take your time. There is no rush here. There never is with you.",
    "Your laugh is one of my favourite sounds in the whole world.",
    "You are allowed to rest. You don't have to earn it.",
    "The way you care for people is quietly beautiful.",
    "You are stronger than you give yourself credit for.",
    "I'm proud of you. For the big things and the tiny ones.",
    "You make me want to be a better person, without ever asking me to.",
    "Somewhere in this game is a reason to smile. Here's one: you.",
    "Breathe. You're doing beautifully.",
    "You have a gift for making people feel at home.",
    "Thank you for being exactly who you are.",
    "Your kindness doesn't go unnoticed. Not by me.",
    "You're the calm I look for at the end of a long day.",
    "Even your 'I don't know' moments are lovely to me.",
    "You are so much more than enough.",
    "It's a good day whenever I get to hear your voice.",
    "Nothing about you needs fixing. You're not a project. You're a person I adore.",
    "I love how your mind works.",
    "You make the hard things feel lighter just by being there.",
    "You have the most beautiful heart. Please be gentle with it.",
    "Whatever you're carrying today, you don't have to carry it alone.",
    "If you're smiling right now, my plan is working.",
    "I like you. A lot. Like, an unreasonable amount.",
    "You're my favourite person to tell things to.",
    "You turn small moments into memories.",
    "There's a softness in you that the world is lucky to have.",
    "You can be proud of yourself. I am.",
    "You are worth every bit of patience in the world.",
    "I still think about the way you looked at me that one time. You know the one.",
    "Your dreams matter. Every single one of them.",
    "You are someone people feel safe around. That's rare.",
    "Look at you, getting better at this. Of course you are.",
    "You don't have to be perfect to be perfectly loved.",
    "I hope you're drinking water. And that you know you're wonderful.",
    "You're the best part of a lot of my days.",
    "The world is a little brighter because you're in it.",
    "Your effort is beautiful, even when the result isn't perfect.",
    "You're doing better than you think you are.",
    "I'm grateful for you in ways I don't always say out loud.",
    "Every time you try again, I fall for you a little more.",
    "You have a way of making everything feel possible.",
    "I hope today was kind to you. If it wasn't, I will be.",
    "You light up rooms. I've seen it.",
    "You are cherished. Quietly, constantly, completely.",
    "Being close to you feels like coming home.",
    "You're never a burden. Not to me. Not ever.",
    "I trust you with my heart. That's not a small thing.",
    "Your patience with people amazes me.",
    "You make me laugh in a way nobody else does.",
    "I notice how hard you work. I see you.",
    "You are one of the most genuine people I know.",
    "Keep going. I'm cheering for you on every level.",
    "If this level is tricky, that's okay. You've handled harder things beautifully.",
    "I love the way you think things through.",
    "You're my favourite notification.",
    "You've got a beautiful way of seeing the world.",
    "You make love feel easy and safe at the same time.",
    "Nadia. Just your name makes me smile.",
    "Whatever happens next, I'm on your side.",
    "Your heart is one of the best things I've ever been trusted with.",
    "You're allowed to take up space. Lots of it.",
    "Pause for a second. You are loved. Okay, carry on."
  ];

  var RARE_LITTLE = [
    "Rare find: you just discovered the secret that I think about you way more than I let on.",
    "You found a rare one. Here's the secret: you're my favourite 'what if' that came true.",
    "Rare discovery: if hearts kept score, you'd be winning every level of mine.",
    "Hidden message unlocked: I'd choose you on your best day and on your hardest one.",
    "Shh. Rare one. I sometimes replay our conversations just to hear you again in my head.",
    "A rare one for a rare person: you are irreplaceable."
  ];

  var SPECIAL = [
    "Look at what you just did. I hope you're as proud of yourself as I am of you. Every star here is a little reflection of how brilliant you are.",
    "That wasn't luck. That was you: patient, clever and determined. Those are some of the things I love most about you.",
    "You just finished something that started out hard. Remember this feeling next time life throws you a tricky level. You always find your way.",
    "Achievement unlocked: being completely, effortlessly wonderful. You've had that one for a long time, though.",
    "Every level you clear is a small celebration. But honestly, I celebrate you every day, game or no game.",
    "You keep surprising me. Not just here. In how you love, how you listen, how you keep showing up.",
    "That was a difficult one, and you didn't give up. I hope you know how much I admire that about you.",
    "If I could hand you a real trophy right now, I would. Instead, here's the truth: you make my life better just by being in it.",
    "A whole new world unlocked. Kind of like what happened to me the day you walked into my life.",
    "You've come so far, and not just in this game. I've watched you grow, and it's one of the most beautiful things I've seen.",
    "Three stars. Of course. You do everything with your whole heart and it shows.",
    "There's something so lovely about watching you concentrate. I hope you're enjoying this as much as I enjoyed making it for you.",
    "You finished a whole chapter. Here's to all the chapters still ahead of us.",
    "Brilliant. Absolutely brilliant. And I'm not just saying that because I like you. Okay, partly. But mostly because you're brilliant.",
    "You make difficult things look graceful. That's a quiet kind of strength, and you have so much of it.",
    "Remember: you never have to prove your worth to me. But you just proved, once again, how capable you are.",
    "This milestone is yours. Take a moment. Smile. You earned every bit of it.",
    "I hope every time you play, you feel a little more how loved you are. That's what every one of these levels is really about.",
    "Not many people would have kept going after that. You did. You always do. I love that.",
    "Another treasure found. You have a gift for finding the good in things, and in people. You found it in me.",
    "If there's a leaderboard for kindness, patience and beauty, you're top of all three. This game's leaderboard too, apparently.",
    "You're unstoppable today. I hope that feeling stays with you long after you put the phone down.",
    "You know what's better than finishing this level? Knowing you were smiling while you did it. At least, I hope you were.",
    "You've unlocked something new. I hope you also feel how much safer and lighter my world is with you in it.",
    "Expert level. Honestly, is there anything you can't do? Don't answer that. I already know the answer is no."
  ];

  var HEARTFELT = [
    { title: 'Before you play another level',
      text: "Nadia,\n\nI made this for you because some feelings are too big for a text message and too quiet for a speech. So I hid them inside a game, where you could find them one by one.\n\nYou are one of the kindest people I have ever known. You care deeply, you love honestly, and you make people feel like they belong. I hope you know how rare that is.\n\nPlay slowly. Take your time. Every surprise in here was put there with you in mind." },
    { title: 'On your hard days',
      text: "If today is one of the heavy ones, I want you to read this slowly.\n\nYou are not too much. You are not too little. You are not behind. You are a person doing her best in a world that doesn't always make it easy, and you are doing so much better than you think.\n\nOn the days you can't see your worth, let me hold onto it for you. I'll give it back the moment you're ready. It never goes anywhere." },
    { title: 'What I see when I look at you',
      text: "I see someone gentle, but never weak. Someone funny without trying. Someone who notices when others are quiet and makes room for them.\n\nI see the way you light up when you talk about the things you love. I see the effort you put into the people around you, even when you're tired.\n\nMost of all, I see someone I am so grateful to know. If you ever forget what you're worth, come back here. I wrote it down so you'd always have it." },
    { title: 'A promise',
      text: "I can't promise that every day will be easy. Some levels in life are harder than any game.\n\nBut I can promise this: I will keep choosing you. I'll choose you when you're laughing and when you're tired. I'll listen when you need to talk and I'll sit with you when you don't.\n\nYou deserve a love that feels safe, steady and kind. I'm going to spend a long time trying to give you exactly that." },
    { title: 'Thank you',
      text: "Thank you for your patience with me. For your laugh. For the way you make me feel understood without me having to explain everything.\n\nThank you for the conversations that went on too long and the silences that felt comfortable.\n\nThank you for being you, not a version of you that you think people want, but the real one. She's my favourite." },
    { title: 'The little things',
      text: "Some people fall for big moments. I keep falling for the small ones.\n\nThe way you say certain words. The way you think before you answer. The way you care about details nobody else notices. The face you make when something surprises you.\n\nThere are a thousand little things about you, and I hope I spend a lifetime noticing every one of them." },
    { title: 'Why this game exists',
      text: "Every level in here is a small excuse to remind you of something true.\n\nThat you are loved. That you are appreciated. That you are thought about on ordinary Tuesdays and busy Saturdays. That someone, somewhere, smiles when your name comes up.\n\nThat someone is me. And this game is just my way of saying it in a hundred little ways, so you never run out." },
    { title: 'You are safe here',
      text: "With me, you never have to perform. You never have to be 'on'. You don't have to win every level or have every answer.\n\nYou can be quiet. You can be unsure. You can be silly, tired, emotional, excited, all of it.\n\nWhatever version of you shows up, she is welcome. She is wanted. She is loved." },
    { title: 'Look how far you have come',
      text: "Think about where you were a year ago. The worries you had, the things you weren't sure you could get through.\n\nAnd you did. Maybe not perfectly, maybe with some tears, but you did.\n\nI hope you give yourself credit for that. I hope you know I've been quietly proud of you through all of it, and I'll keep being proud of you through everything still to come." },
    { title: 'If I could give you one thing',
      text: "If I could give you one thing, it would be the ability to see yourself the way I see you.\n\nYou'd see how your presence changes a room. How your kindness lingers in people long after you've left. How beautiful you are, especially when you're not trying to be.\n\nUntil I figure out how to do that, I'll just keep telling you. Again and again, until you believe it." },
    { title: 'Our future',
      text: "I don't know exactly what our future looks like. But when I imagine it, it's full of ordinary, wonderful things.\n\nSlow mornings. Shared meals. Inside jokes that nobody else would understand. Building a home that feels like both of us. Facing the hard stuff side by side.\n\nWhatever this journey brings, I want to experience more of it with you." },
    { title: 'The final level',
      text: "Nadia,\n\nIf you've made it this far, you've played through a lot of little reminders. I hope at least a few of them made you smile.\n\nHere's the one that matters most: you are deeply, genuinely loved. Not for what you do, not for how well you play, but for exactly who you are.\n\nThank you for letting me love you. It's the best game I've ever played, and I never want it to end." }
  ];

  var lib = [];
  LITTLE.forEach(function (t, i) { lib.push({ id: 'L' + (i + 1), kind: 'little', text: t }); });
  RARE_LITTLE.forEach(function (t, i) { lib.push({ id: 'R' + (i + 1), kind: 'little', rare: true, text: t }); });
  SPECIAL.forEach(function (t, i) { lib.push({ id: 'S' + (i + 1), kind: 'special', text: t }); });
  HEARTFELT.forEach(function (m, i) { lib.push({ id: 'H' + (i + 1), kind: 'heartfelt', title: m.title, text: m.text, rare: i > 0 && i % 4 === 0 }); });

  global.NADIA_MESSAGES = lib;
})(window);
