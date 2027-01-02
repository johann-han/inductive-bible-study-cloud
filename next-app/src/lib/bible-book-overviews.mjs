// Concise study introductions and chapter-level outlines for the 66-book Protestant canon.
// Chapter ranges are navigational groupings, not claims that every book follows a single literary form.
const book = (genre, overview, purpose, centralTheme, keyThemes, sections) => ({
  genre,
  overview,
  purpose,
  centralTheme,
  keyThemes,
  outline: sections.map(([title, range, startChapter, endChapter, summary]) => ({
    title, range, startChapter, endChapter, summary
  }))
});

export const BIBLE_BOOK_OVERVIEWS = Object.freeze({
  "Genesis": book("Law · Origins and patriarchal narrative",
    "Genesis moves from the creation of the world to the beginnings of Israel’s family. Its two broad movements are the primeval history (chapters 1–11) and the ancestral narratives (chapters 12–50), tracing creation, human rebellion, judgment, covenant promise and providence.",
    "To introduce the Creator and the world, explain the origins of human brokenness and show how God begins to fulfil his purposes through the promises made to Abraham and his family.",
    "The Creator’s promise and providential faithfulness to the family through whom blessing will reach the nations.",
    ["Creation and humanity","Sin and judgment","Covenant promise","Land, descendants and blessing","Providence and family"], [
      ["Creation and humanity","1–2",1,2,"God creates an ordered and good world, places humanity within it and establishes human vocation and relationship."],
      ["The fall and its spread","3–5",3,5,"Human disobedience brings alienation, toil and death; violence and the consequences of sin spread through the generations."],
      ["The flood and the nations","6–11",6,11,"The flood brings judgment and preservation, while the covenant with Noah and the nations narrative lead toward Babel."],
      ["Abraham and the covenant promise","12–25",12,25,"God calls Abraham, promises land and descendants, confirms the covenant and tests Abraham’s trust."],
      ["Isaac, Jacob and the family of promise","26–36",26,36,"The promise continues through Isaac and Jacob as family conflict, blessing and transformation shape Israel’s beginnings."],
      ["Joseph and God’s providence","37–50",37,50,"Joseph’s suffering and rise in Egypt preserve the family during famine and bring Genesis to its closing hope."]
    ]),
  "Exodus": book("Law · Deliverance and covenant narrative",
    "Exodus tells how God delivers Israel from forced labour in Egypt, brings the people through the sea and forms them into a covenant community at Sinai. Its final movement centres on the tabernacle and God’s presence among the people.",
    "To show God’s power to save, his faithfulness to the patriarchal promises, the formation of Israel as his covenant people and the importance of worship shaped by his presence and instruction.",
    "The Lord redeems his people and dwells among them as their covenant God.",
    ["Deliverance","Covenant","Worship","Holiness","God’s presence"], [
      ["Israel’s oppression and Moses’ call","1–6",1,6,"Israel’s growth is met by Egyptian oppression; Moses is preserved, called and commissioned to confront Pharaoh."],
      ["The plagues and Passover","7–12",7,12,"The plagues expose the limits of Egypt’s power, and Passover marks Israel’s deliverance from judgment."],
      ["The sea, wilderness and provision","13–18",13,18,"God leads Israel through the sea, provides in the wilderness and teaches the people to depend on him."],
      ["Covenant at Sinai","19–24",19,24,"God establishes the covenant, gives the Ten Commandments and sets out instructions for life as his people."],
      ["Plans for the tabernacle and priesthood","25–31",25,31,"Instructions describe the sanctuary, its furnishings, priestly service and the rhythm of Sabbath."],
      ["The golden calf and covenant renewal","32–34",32,34,"Israel’s idolatry brings covenant crisis; Moses intercedes and the Lord renews the covenant."],
      ["The tabernacle completed","35–40",35,40,"The people construct the tabernacle, and the glory of the Lord fills it."]
    ]),
  "Leviticus": book("Law · Priestly instruction and holiness",
    "Leviticus explains the sacrifices, priestly ministry, purity practices, moral responsibilities and sacred calendar that shape Israel’s worship. The Day of Atonement stands near the centre, joining cleansing, forgiveness and access to God.",
    "To instruct Israel in approaching the holy God and living as a people set apart for him, with worship, ethics and community life governed by holiness.",
    "The holy God makes a way for his people to worship him and live in holiness.",
    ["Sacrifice and atonement","Priestly service","Purity","Moral holiness","Sabbath and sacred time"], [
      ["Offerings and sacrifices","1–7",1,7,"The main offerings are described, including burnt, grain, fellowship, purification and reparation offerings."],
      ["Priests appointed and inaugurated","8–10",8,10,"Aaron and his sons begin their ministry; the account stresses reverence and faithful worship."],
      ["Clean and unclean: purity in daily life","11–15",11,15,"Food, childbirth and bodily conditions are addressed within Israel’s system of ritual purity."],
      ["The Day of Atonement","16–17",16,17,"The annual rite provides cleansing for the sanctuary and people; life and blood are treated as sacred."],
      ["Holiness in relationships and community","18–22",18,22,"Laws address sexual conduct, justice, care for neighbours, priestly holiness and acceptable offerings."],
      ["Festivals, Sabbath years and Jubilee","23–25",23,25,"Israel’s calendar and economic life are ordered around worship, rest, release and trust in God."],
      ["Covenant consequences and dedicated gifts","26–27",26,27,"Blessing and discipline are set before Israel, followed by regulations concerning vows and dedicated things."]
    ]),
  "Numbers": book("Law · Wilderness journey and census narrative",
    "Numbers follows Israel from Sinai through the wilderness to the plains of Moab. Census lists and camp arrangements frame stories of complaint, rebellion, discipline, leadership and God’s continuing provision.",
    "To show both the seriousness of covenant rebellion and the faithfulness of God, who preserves a new generation and prepares it to enter the promised land.",
    "God remains faithful to his promise while forming a trusting and obedient people.",
    ["Wilderness testing","Rebellion and discipline","Leadership","God’s provision","The next generation"], [
      ["Order and preparation at Sinai","1–10",1,10,"Israel is numbered, arranged for travel and worship, and prepared to depart from Sinai."],
      ["Complaints and the failed entry into the land","11–14",11,14,"Repeated complaints culminate in the spies’ report and the people’s refusal to trust God."],
      ["Priestly instruction and wilderness discipline","15–19",15,19,"Additional laws, Korah’s rebellion and provisions for purification address the covenant community."],
      ["Journey, conflict and Balaam","20–25",20,25,"The generation moves toward Moab amid leadership loss, battles, and Balaam’s inability to curse Israel."],
      ["A new generation prepared for the land","26–36",26,36,"A new census, inheritance instructions, offerings, boundaries and settlement arrangements prepare Israel for entry."]
    ]),
  "Deuteronomy": book("Law · Covenant renewal and instruction",
    "Deuteronomy presents Moses’ final speeches on the plains of Moab before Israel enters the land. It recalls the wilderness journey, restates the covenant instruction and calls the people to wholehearted love and obedience.",
    "To prepare the next generation to live faithfully in the land by remembering God’s acts, understanding the covenant and choosing life through love and obedience.",
    "Remember the Lord, love him wholeheartedly and live faithfully under his covenant.",
    ["Remembering","Love for God","Covenant loyalty","Justice and worship","Blessing and curse"], [
      ["Remember the journey and the Lord’s faithfulness","1–4",1,4,"Moses reviews the journey from Horeb, the refusal at Kadesh and victories east of the Jordan."],
      ["The covenant and wholehearted love","5–11",5,11,"The commandments are recalled and Israel is called to love the Lord, remember his grace and reject idolatry."],
      ["Covenant instruction for life in the land","12–26",12,26,"Worship, leadership, justice, family, community and economic life are ordered by covenant instruction."],
      ["Covenant choice: blessing, curse and life","27–30",27,30,"The people are called to covenant renewal and faced with the choice between life and death."],
      ["Moses’ final words and transition","31–34",31,34,"Joshua is commissioned, Moses’ song and blessing are given, and Moses’ death closes the book."]
    ]),
  "Joshua": book("Historical narrative",
    "Joshua recounts Israel’s entry into Canaan, the major campaigns and the distribution of the land among the tribes. Its closing chapters call the people to covenant loyalty after the promise of land has been substantially fulfilled.",
    "To testify to God’s faithfulness in giving the land and to call Israel to serve the Lord with undivided loyalty.",
    "The Lord keeps his promise; his people must respond with faithful allegiance.",
    ["Promise fulfilled","Courage and obedience","Land and inheritance","Covenant renewal","Faithfulness"], [
      ["Preparation and entry across the Jordan","1–5",1,5,"Joshua is commissioned, Rahab shelters the spies, and Israel crosses the Jordan and renews covenant practices."],
      ["The central campaigns","6–8",6,8,"Jericho falls, Achan’s sin is exposed, and Ai is taken after Israel deals with the breach."],
      ["Campaigns in the south and north","9–12",9,12,"Treaties, battles and victories establish Israel’s control across major regions."],
      ["The land distributed among the tribes","13–21",13,21,"Territories, cities of refuge and Levitical towns are assigned according to the tribal inheritance."],
      ["Covenant unity and final challenge","22–24",22,24,"The eastern tribes explain their altar, and Joshua calls all Israel to choose whom they will serve."]
    ]),
  "Judges": book("Historical narrative",
    "Judges describes Israel’s life in the land before the monarchy. A repeated pattern of unfaithfulness, oppression, crying out and deliverance is followed by increasingly disturbing accounts of social and spiritual collapse.",
    "To expose the consequences of abandoning the Lord’s covenant and the need for faithful leadership, while showing God’s repeated mercy to an unfaithful people.",
    "When everyone does what is right in their own eyes, covenant life descends into disorder.",
    ["Covenant unfaithfulness","Cycles of oppression and rescue","Imperfect deliverers","Idolatry","Need for faithful leadership"], [
      ["Incomplete conquest and the cycle explained","1–3",1,3,"Israel fails to remove many inhabitants, and the recurring pattern of rebellion and deliverance is introduced."],
      ["Deborah, Barak and Gideon","4–8",4,8,"God delivers Israel through Deborah and Barak, then through Gideon despite fear and weakness."],
      ["Abimelech and the minor judges","9–12",9,12,"Abimelech’s violent rule and the accounts of later judges reveal the instability of Israel’s leadership."],
      ["Samson and the Philistine conflict","13–16",13,16,"Samson’s birth, calling, compromised life and final act form a deliverance story marked by personal failure."],
      ["Idolatry and violence in Israel","17–21",17,21,"Private and tribal idolatry culminate in civil violence, showing the depths of Israel’s disorder."]
    ]),
  "Ruth": book("Historical narrative · Family and redemption",
    "Ruth is a short narrative set in the days of the judges. Through the loyalty of Ruth, the integrity of Boaz and the providence of God, a family crisis becomes part of the ancestry of David.",
    "To portray loyal love, responsible kindness and God’s quiet providence, and to connect the family of David with the wider story of Israel.",
    "God works through faithful love and ordinary decisions to preserve a family and advance his purposes.",
    ["Loyal love","Providence","Redemption and family duty","Belonging","Davidic ancestry"], [
      ["Loss and a decision to return","1",1,1,"Naomi returns to Bethlehem after bereavement, accompanied by Ruth’s pledge of loyalty."],
      ["Ruth meets Boaz","2",2,2,"Ruth gleans in Boaz’s field and experiences protection and generous provision."],
      ["A request for redemption","3",3,3,"Naomi guides Ruth to seek the protection and family responsibility of a near kinsman."],
      ["Redemption, marriage and family line","4",4,4,"Boaz completes the public redemption, marries Ruth and becomes part of David’s ancestry."]
    ]),
  "1 Samuel": book("Historical narrative",
    "First Samuel traces the transition from the period of the judges to Israel’s monarchy. Samuel’s prophetic leadership, Saul’s troubled kingship and David’s rise show the importance of hearing and obeying the Lord.",
    "To explain the establishment of kingship in Israel and distinguish outward status from the heart that listens to God.",
    "The Lord is the true King and looks for obedient trust rather than outward appearance.",
    ["Prophetic leadership","Kingship","Obedience","The heart","David’s rise"], [
      ["Samuel’s birth and call","1–7",1,7,"Hannah’s prayer, Samuel’s calling and the ark narratives establish Samuel as prophet and judge."],
      ["Israel asks for a king; Saul is appointed","8–12",8,12,"The people demand a king, Saul is chosen and Samuel sets out the responsibilities of covenant kingship."],
      ["Saul’s disobedience and rejection","13–15",13,15,"Saul’s impatience and refusal to obey lead to the announcement that his dynasty will not endure."],
      ["David is chosen and rises","16–20",16,20,"David is anointed, defeats Goliath and becomes increasingly prominent as Saul grows jealous."],
      ["David pursued by Saul","21–31",21,31,"David lives as a fugitive, refuses to kill Saul and eventually learns of Saul’s death in battle."]
    ]),
  "2 Samuel": book("Historical narrative",
    "Second Samuel records David’s reign, from the establishment of Jerusalem to the crises within his household and kingdom. The Davidic covenant provides a theological centre, while David’s sin and its consequences expose the cost of royal failure.",
    "To present the rise and complexity of David’s kingdom, record God’s covenant promise and show the destructive consequences of sin even in the life of a chosen king.",
    "God’s covenant promise stands, while human sin brings painful consequences.",
    ["Davidic covenant","Kingship and justice","Sin and repentance","Family conflict","Mercy and judgment"], [
      ["David becomes king and establishes Jerusalem","1–8",1,8,"David mourns Saul and Jonathan, unites the tribes, captures Jerusalem and receives the covenant promise."],
      ["Kindness, victory and David’s sin","9–12",9,12,"David shows kindness to Mephibosheth, then commits adultery and arranges Uriah’s death; Nathan confronts him."],
      ["Absalom’s rebellion and its aftermath","13–20",13,20,"Family violence escalates into rebellion, David flees Jerusalem and the revolt ends with Absalom’s death."],
      ["Closing accounts of David’s reign","21–24",21,24,"Final episodes, songs, mighty men and the census narrative reflect on David’s reign and the cost of his actions."]
    ]),
  "1 Kings": book("Historical narrative",
    "First Kings begins with Solomon’s succession, wisdom and temple, then follows the division of the kingdom into Israel in the north and Judah in the south. The ministries of Elijah expose the conflict between the Lord and Baal worship.",
    "To evaluate Israel’s kings by covenant faithfulness, explain the division of the kingdom and show the prophetic challenge to idolatry.",
    "The kingdom’s security depends on loyalty to the Lord, not royal power or political alliances.",
    ["Solomon’s wisdom","Temple and worship","Kingdom division","Idolatry","Prophetic confrontation"], [
      ["Solomon’s accession and wisdom","1–4",1,4,"Solomon secures the throne, asks for wisdom and establishes the administration of the kingdom."],
      ["The temple and Solomon’s reign","5–11",5,11,"The temple is built and dedicated; Solomon’s wealth and alliances grow, but his divided loyalty brings judgment."],
      ["The kingdom divides","12–16",12,16,"Rehoboam’s harshness divides the kingdom, and northern and southern kings are evaluated."],
      ["Elijah confronts Ahab and Baal worship","17–19",17,19,"Elijah announces drought, witnesses God’s provision and confronts Baal worship at Carmel before receiving renewed direction."],
      ["Ahab’s final years and the divided kingdoms","20–22",20,22,"Ahab’s conflicts, injustice and final battle are set beside the continuing decline of both kingdoms."]
    ]),
  "2 Kings": book("Historical narrative",
    "Second Kings follows the ministries of Elijah and Elisha and the later history of Israel and Judah. Despite prophetic warnings and occasional reform, both kingdoms persist in covenant unfaithfulness and eventually go into exile.",
    "To explain the fall of Israel and Judah as the outcome of long-standing covenant rebellion, while showing that prophetic warning and God’s word remain reliable.",
    "Persistent covenant unfaithfulness leads to exile, but God’s word continues to stand.",
    ["Prophetic ministry","Idolatry","Reform","Exile","The reliability of God’s word"], [
      ["Elijah’s final ministry and Elisha’s succession","1–8",1,8,"Elijah is taken up, Elisha succeeds him, and prophetic signs reveal God’s care and authority."],
      ["Jehu’s revolution and Israel’s fall","9–17",9,17,"Jehu removes Ahab’s house but not the northern idolatrous system; Samaria falls to Assyria."],
      ["Hezekiah and the Assyrian threat","18–20",18,20,"Hezekiah trusts the Lord during Assyria’s invasion and receives deliverance, healing and a warning about Babylon."],
      ["Manasseh, Josiah and Judah’s decline","21–23",21,23,"Manasseh’s evil is followed by Josiah’s reform, but the nation’s judgment is not averted."],
      ["Jerusalem falls and exile begins","24–25",24,25,"Babylon takes Jerusalem, destroys the temple and deports the people; the book ends with a sign of hope."]
    ]),
  "1 Chronicles": book("Historical narrative · Genealogies and Davidic worship",
    "First Chronicles begins with genealogies that locate Israel within a wider human and tribal story, then concentrates on David’s reign. Its account highlights worship, the ark, the organisation of temple service and preparations for Solomon.",
    "To remind the returned community of its identity and worship traditions, and to present David’s preparations for the temple as a model of ordered service to God.",
    "The people of God are to remember their identity and worship the Lord faithfully.",
    ["Tribal identity","Davidic kingship","The ark and worship","Temple preparation","Ordered service"], [
      ["Genealogies from Adam to Israel’s tribes","1–9",1,9,"The genealogies trace the people’s ancestry and identify the tribes and families, including those associated with Jerusalem."],
      ["Saul’s death and David’s rise","10–12",10,12,"Saul’s death is linked to unfaithfulness; David gains support from Israel’s warriors."],
      ["The ark brought to Jerusalem","13–16",13,16,"After an initial failure, the ark is brought to Jerusalem with careful preparation, celebration and worship."],
      ["The Davidic covenant and David’s victories","17–20",17,20,"God promises an enduring house to David, and the narrative records victories and royal conflicts."],
      ["The census and temple preparations","21–29",21,29,"The census brings judgment and a place for the future temple; David organises materials, leaders and worshippers and commissions Solomon."]
    ]),
  "2 Chronicles": book("Historical narrative · Judah and temple worship",
    "Second Chronicles begins with Solomon’s temple and follows the kings of Judah from the kingdom’s division to the Babylonian exile. It gives special attention to temple worship, reform, prophetic warning and the consequences of seeking or forsaking the Lord.",
    "To interpret Judah’s history for a later generation, stressing the centrality of worship, repentance and seeking the Lord.",
    "Seeking the Lord brings help; turning from him brings covenant consequences.",
    ["Temple worship","Davidic dynasty","Reform and repentance","Prophetic warning","Exile and restoration"], [
      ["Solomon’s wisdom and temple","1–9",1,9,"Solomon receives wisdom, builds and dedicates the temple, and rules with great influence."],
      ["The divided kingdom and early kings of Judah","10–20",10,20,"Rehoboam’s reign begins the divided monarchy; Asa and Jehoshaphat are notable for reforms and seeking God."],
      ["Judah’s decline and failed kings","21–28",21,28,"Several kings abandon the Lord, bringing violence, invasion and spiritual decline."],
      ["Hezekiah and Josiah: reform and Passover","29–35",29,35,"Hezekiah and Josiah renew worship and covenant practice, but later events show reform’s limits."],
      ["Jerusalem’s fall and Cyrus’s decree","36",36,36,"Judah’s rebellion ends in exile and the temple’s destruction; Cyrus’s decree opens the way for return."]
    ]),
  "Ezra": book("Historical narrative · Return and restoration",
    "Ezra recounts two stages of return from exile: the first under Zerubbabel and the later mission of Ezra. The rebuilding of the temple and the renewed attention to the Law frame the community’s restoration.",
    "To show that restoration depends on God’s faithfulness and that the returned community must order its life around worship and the instruction of the Law.",
    "God restores his people and calls them to renewed covenant faithfulness.",
    ["Return from exile","Temple rebuilding","Worship","The Law","Community holiness"], [
      ["The first return and temple foundation","1–3",1,3,"Cyrus authorises return; the people rebuild the altar and lay the temple foundation."],
      ["Opposition and completion of the temple","4–6",4,6,"Opposition delays the work, but royal records and prophetic encouragement lead to completion and dedication."],
      ["Ezra’s mission and concern for the Law","7–8",7,8,"Ezra receives authority to teach the Law and leads a prayerful journey to Jerusalem."],
      ["Confession and community reform","9–10",9,10,"The community confronts covenant compromise through confession and a difficult process of reform."]
    ]),
  "Nehemiah": book("Historical narrative · Jerusalem’s restoration",
    "Nehemiah tells of the rebuilding of Jerusalem’s walls and the spiritual renewal of the returned community. Practical leadership, opposition, public reading of the Law and covenant commitments all contribute to the restoration.",
    "To record how Jerusalem’s physical restoration and the people’s renewal were pursued through prayer, wise leadership and renewed commitment to God’s instruction.",
    "The community is strengthened as it works, worships and reforms under God’s word.",
    ["Prayerful leadership","Rebuilding","Scripture and renewal","Covenant commitment","Community reform"], [
      ["Nehemiah’s prayer and the wall rebuilt","1–7",1,7,"Nehemiah receives permission to rebuild, organises the work and overcomes opposition until the wall is completed."],
      ["The Law read and covenant renewed","8–10",8,10,"Ezra reads and explains the Law; the people confess, celebrate and make covenant commitments."],
      ["Jerusalem resettled and community ordered","11–13",11,13,"Residents are assigned, the wall is dedicated and Nehemiah addresses further abuses and reforms."]
    ]),
  "Esther": book("Historical narrative · Diaspora deliverance",
    "Esther is set among Jewish communities in the Persian Empire. Through a reversal of fortune, the courage of Esther and the actions of Mordecai, a plan to destroy the Jews is overturned; the book explains the origin of Purim.",
    "To celebrate the preservation of the Jewish people and show how courageous action and unseen providence can work together in a time of danger.",
    "The threatened people are preserved through courage, timing and providential reversal.",
    ["Providence","Courage","Identity in exile","Reversal","Remembering deliverance"], [
      ["Esther becomes queen","1–2",1,2,"Vashti is removed, Esther is chosen as queen and Mordecai uncovers a plot against the king."],
      ["Haman’s plot against the Jews","3–5",3,5,"Haman obtains a decree against the Jews; Esther risks approaching the king and prepares a sequence of banquets."],
      ["The reversal and the Jews’ deliverance","6–8",6,8,"Mordecai is honoured, Haman is exposed and a new decree allows the Jews to defend themselves."],
      ["Purim established","9–10",9,10,"The Jews celebrate deliverance through Purim, and Mordecai’s position is recognised."]
    ]),
  "Job": book("Wisdom literature · Dialogue and poetry",
    "Job explores the suffering of a righteous man through prose narrative and extended poetic debate. Job’s friends offer inadequate explanations, while God’s speeches challenge human limits without giving a simple account of every cause of suffering.",
    "To challenge simplistic explanations of suffering, encourage humility before God and affirm that genuine faith can bring honest lament and questions.",
    "Human understanding is limited; faithful trust must be grounded in God’s wisdom and sovereignty.",
    ["Suffering","Lament","Wisdom and limits","Friendship and counsel","God’s sovereignty"], [
      ["Job’s integrity and testing","1–2",1,2,"Job’s life is tested through profound loss, yet he retains a serious engagement with God."],
      ["Job’s lament and first cycles of debate","3–14",3,14,"Job voices anguish while Eliphaz, Bildad and Zophar begin to interpret his suffering."],
      ["Further debate and contested explanations","15–21",15,21,"The friends repeat their arguments; Job rejects their assumptions and maintains his plea for justice."],
      ["Wisdom, accusation and Job’s defence","22–31",22,31,"The speeches intensify, wisdom is shown to be beyond human purchase, and Job gives a final defence."],
      ["Elihu’s speeches","32–37",32,37,"Elihu challenges both Job and the friends and stresses God’s greatness and instruction."],
      ["The Lord answers and Job is restored","38–42",38,42,"God’s speeches reveal the scale of creation beyond human control; Job responds humbly and his fortunes are restored."]
    ]),
  "Psalms": book("Poetry and worship · A five-book collection",
    "Psalms gathers prayers, hymns, laments, thanksgiving songs, royal poems and wisdom reflections. Its five-book arrangement gives voice to praise, grief, confession, trust and hope across the life of God’s people.",
    "To give God’s people language for worship and prayer in every season, shaping their affections and hopes around God’s character, kingship and faithfulness.",
    "The Lord reigns and is worthy of praise, trust, confession and hope.",
    ["Praise","Lament","Thanksgiving","Kingship and Messiah","Wisdom and trust"], [
      ["Book I: personal trust and lament","1–41",1,41,"The opening collection contrasts the righteous and wicked and gives voice to Davidic prayer, trust and deliverance."],
      ["Book II: kingdom, refuge and hope","42–72",42,72,"Laments and royal psalms express longing for God, confidence in his reign and hope for righteous rule."],
      ["Book III: crisis and the apparent collapse of the kingdom","73–89",73,89,"Wisdom and communal lament wrestle with injustice, the sanctuary and the apparent failure of the Davidic promise."],
      ["Book IV: the eternal King and human frailty","90–106",90,106,"The Lord’s eternal rule is celebrated against human weakness, wilderness history and the need for mercy."],
      ["Book V: thanksgiving, pilgrimage and final praise","107–150",107,150,"Songs of rescue, ascent, instruction and praise lead to the great concluding hallelujah."]
    ]),
  "Proverbs": book("Wisdom literature · Instruction and sayings",
    "Proverbs is a collection of wisdom teaching, poems and sayings about life before God. It begins with extended instruction on the pursuit of wisdom and gathers shorter sayings about speech, work, relationships, justice and character.",
    "To train readers in wise, disciplined and upright living by grounding practical decisions in reverence for the Lord.",
    "The fear of the Lord is the beginning of knowledge and wise living.",
    ["Fear of the Lord","Wisdom and folly","Speech","Work and diligence","Justice and relationships"], [
      ["The call to seek wisdom","1–9",1,9,"A father’s instruction and personified Wisdom invite the learner to reject folly and pursue the fear of the Lord."],
      ["Solomon’s proverbs: wise conduct","10–24",10,24,"Concise sayings address speech, work, relationships, justice, humility, wealth and the moral shape of daily life."],
      ["Additional collections of Solomon’s sayings","25–29",25,29,"Further proverbs explore leadership, self-control, conflict, social responsibility and the consequences of folly."],
      ["Words of Agur and Lemuel; the capable woman","30–31",30,31,"The closing sayings emphasise humility before God, wise rule and a life marked by wisdom and strength."]
    ]),
  "Ecclesiastes": book("Wisdom literature · Philosophical reflection",
    "Ecclesiastes reflects honestly on work, pleasure, wisdom, injustice, time and mortality. Its recurring language of vapour or transience questions what human effort can secure and directs readers to receive life as God’s gift.",
    "To expose the limits of achievement and human control, teach sober wisdom about life under the sun and call readers to reverent living before God.",
    "Life is transient and beyond human mastery; receive God’s gifts and live in reverence before him.",
    ["Transience","Work and achievement","Time and mortality","Wisdom and limits","Fear of God"], [
      ["The problem of transience","1–2",1,2,"The Teacher tests wisdom, pleasure and achievement and finds that human accomplishment cannot secure lasting gain."],
      ["Time, injustice and the limits of control","3–6",3,6,"Reflections on time, oppression, work, worship and wealth show the limits of human understanding and power."],
      ["Wisdom for an uncertain life","7–10",7,10,"Practical reflections weigh wisdom and folly, justice, mortality, leadership and the unpredictability of events."],
      ["Live wisely and remember the Creator","11–12",11,12,"Readers are urged to act with courage, remember the Creator and recognise the final accountability of human life."]
    ]),
  "Song of Solomon": book("Poetry · Love poetry",
    "Song of Solomon is a collection of lyrical poems celebrating desire, affection, beauty and mutual delight between lovers. Its images and voices portray love as a powerful and joyful part of human life.",
    "To celebrate covenantal love and the goodness of desire within faithful relationship, while inviting careful reading of its poetic imagery and voices.",
    "Love is a powerful gift to be cherished, protected and celebrated.",
    ["Love and desire","Mutual delight","Beauty","Commitment","Poetic imagery"], [
      ["Longing and mutual admiration","1–2",1,2,"The lovers express desire, attraction and delight, with recurring images of gardens, fragrance and spring."],
      ["Searching, commitment and the wedding imagery","3–5",3,5,"The poems portray seeking and finding, celebration, intimacy and the strength of mutual affection."],
      ["Renewed admiration and enduring love","6–8",6,8,"The lovers affirm one another, celebrate the power of love and conclude with images of its strength and value."]
    ]),
  "Isaiah": book("Major prophet · Prophetic poetry and narrative",
    "Isaiah speaks to Judah and Jerusalem across a period of political danger, moral failure and hope. The book moves from judgment and the threat of exile to comfort, restoration and a vision of God’s renewed people and creation.",
    "To confront covenant unfaithfulness, announce God’s holiness and judgment, and hold out hope for salvation, the servant, the coming king and the renewal of God’s people.",
    "The Holy One of Israel judges sin and promises salvation and restoration.",
    ["Holiness of God","Judgment and hope","Messianic kingship","The servant","New creation"], [
      ["Judah’s sin, judgment and hope","1–12",1,12,"Isaiah confronts injustice and empty worship, announces judgment and offers hope through the promised child and renewed remnant."],
      ["Oracles concerning the nations","13–27",13,27,"The Lord’s rule over the nations exposes human pride and points toward deliverance and a future feast."],
      ["Warnings and the promise of God’s protection","28–35",28,35,"Judah is warned against false security and political schemes; God promises a righteous king and a transformed way."],
      ["Hezekiah and the Assyrian crisis","36–39",36,39,"The Assyrian threat is met by prayer and deliverance, while Hezekiah’s later actions anticipate exile."],
      ["Comfort and the incomparable Creator","40–48",40,48,"God comforts his people, exposes idols and declares his power to redeem and use Cyrus in the return."],
      ["The servant and salvation for the nations","49–57",49,57,"The servant’s mission, suffering and vindication are set alongside the invitation to receive God’s salvation."],
      ["True worship and the new creation","58–66",58,66,"Justice and genuine worship are required as God promises a renewed community and new heavens and earth."]
    ]),
  "Jeremiah": book("Major prophet · Prophetic narrative and poetry",
    "Jeremiah proclaims God’s word to Judah during the years leading to Jerusalem’s fall. His calls to repentance, symbolic actions, laments and messages of judgment are balanced by promises of restoration and a new covenant.",
    "To explain the spiritual causes of Judah’s collapse, call the people to repent and offer hope that God will restore them and renew the covenant.",
    "Covenant rebellion brings judgment, yet God promises a new covenant and restored future.",
    ["Repentance","Idolatry and injustice","Judgment and exile","The new covenant","Restoration"], [
      ["Jeremiah’s call and early warnings","1–6",1,6,"Jeremiah is commissioned and exposes Judah’s covenant unfaithfulness while warning of invasion from the north."],
      ["Temple sermon, persecution and personal laments","7–20",7,20,"The people are warned against false confidence in the temple; Jeremiah suffers opposition and laments his calling."],
      ["Warnings to kings, prophets and the exiles","21–29",21,29,"Judgment is announced against corrupt leadership, while the exiles are urged to seek the Lord where they live."],
      ["The book of consolation and the new covenant","30–33",30,33,"Promises of return, healing, a renewed Davidic hope and a new covenant are given."],
      ["Jerusalem’s final years and the aftermath","34–45",34,45,"The final siege, fall and flight are narrated alongside Jeremiah’s continued witness and Baruch’s account."],
      ["Oracles against the nations","46–51",46,51,"Judgment is announced against surrounding nations, including Babylon, under the Lord’s rule."],
      ["The fall of Jerusalem recalled","52",52,52,"The siege, destruction and exile are summarised, with a closing note about Jehoiachin’s release."]
    ]),
  "Lamentations": book("Poetry · Communal lament",
    "Lamentations contains five carefully shaped poems mourning Jerusalem’s destruction. The poems give language to grief, confession and bewilderment while recalling God’s steadfast love and pleading for restoration.",
    "To lament the catastrophe honestly, recognise the seriousness of sin and suffering, and keep hope and prayer alive before God.",
    "The people grieve under judgment and appeal to God’s compassion and faithfulness.",
    ["Lament","Confession","Suffering","Steadfast love","Hope and restoration"], [
      ["The desolate city","1",1,1,"Jerusalem is personified as a bereaved woman whose isolation and suffering are described."],
      ["The Lord’s judgment and the city’s grief","2",2,2,"The poem confronts the devastation of Jerusalem and the experience of divine judgment."],
      ["Personal suffering and remembered hope","3",3,3,"A voice of intense suffering recalls the Lord’s mercies and waits for his salvation."],
      ["The reversal of Jerusalem’s former glory","4",4,4,"The poem contrasts the city’s former honour with famine, violence and the collapse of leadership."],
      ["A communal plea for restoration","5",5,5,"The people name their suffering and ask the Lord to restore them and renew their days."]
    ]),
  "Ezekiel": book("Major prophet · Visions and symbolic action",
    "Ezekiel ministers among the exiles in Babylon through visions, symbolic actions and prophetic messages. The book moves from the departure of God’s glory and judgment on Jerusalem to promises of a new heart, restored people and renewed temple.",
    "To show that exile is the result of covenant rebellion, affirm God’s holiness and sovereignty, and announce the spiritual and communal restoration he will bring.",
    "God’s glory, judgment and restoring presence govern the future of his people.",
    ["Glory of God","Personal responsibility","Judgment of nations","New heart and Spirit","Restoration and presence"], [
      ["Ezekiel’s call and the glory of the Lord","1–3",1,3,"A vision of God’s glory commissions Ezekiel as watchman to the exiles."],
      ["Signs and oracles announcing Jerusalem’s judgment","4–24",4,24,"Symbolic actions and speeches expose Jerusalem’s idolatry and injustice; the glory departs from the temple."],
      ["Oracles against surrounding nations","25–32",25,32,"Judgment is announced against nations whose pride and violence oppose God’s purposes."],
      ["The watchman, new heart and restored people","33–39",33,39,"After news of Jerusalem’s fall, Ezekiel announces responsibility, a new heart, the dry bones vision and future restoration."],
      ["The renewed temple, land and divine presence","40–48",40,48,"A detailed vision describes the restored sanctuary, worship, land distribution and the Lord’s returning presence."]
    ]),
  "Daniel": book("Major prophet · Court narratives and apocalyptic visions",
    "Daniel combines stories of faithful Jews serving in foreign courts with visions of kingdoms, conflict and God’s final kingdom. It encourages faithfulness under pressure and confidence that human empires remain subject to God.",
    "To strengthen God’s people to remain faithful in foreign settings and to assure them that God rules history and will establish his everlasting kingdom.",
    "The Most High rules over earthly kingdoms and vindicates those who remain faithful to him.",
    ["Faithfulness in exile","God’s sovereignty","Kingdoms and judgment","Perseverance","Everlasting kingdom"], [
      ["Faithful life in the Babylonian court","1–2",1,2,"Daniel and his companions remain faithful in exile; Daniel interprets the king’s dream of successive kingdoms."],
      ["Deliverance from imperial pressure","3–6",3,6,"The friends survive the furnace, and Daniel survives the lions’ den as rulers learn of God’s authority."],
      ["Visions of kingdoms and the Son of Man","7–8",7,8,"Daniel sees beasts representing kingdoms and receives visions of judgment and future conflict."],
      ["Prayer, confession and the seventy weeks","9",9,9,"Daniel confesses Israel’s sin and receives an answer concerning the future of Jerusalem and God’s purposes."],
      ["Final vision and promise of deliverance","10–12",10,12,"A final vision portrays conflict, distress, resurrection and the promised vindication of God’s people."]
    ]),
  "Hosea": book("Minor prophet · Prophetic poetry and symbolic action",
    "Hosea’s family life becomes a sign of Israel’s unfaithfulness and the Lord’s persistent love. The prophet exposes idolatry, corrupt leadership and false alliances while calling Israel to return to the God who can heal and restore.",
    "To expose Israel’s covenant betrayal and call the people to return to the Lord, whose faithful love remains the basis for hope.",
    "The Lord’s steadfast love confronts unfaithfulness and invites his people to return.",
    ["Covenant love","Idolatry","Judgment","Repentance","Healing and restoration"], [
      ["Hosea’s marriage as a sign","1–3",1,3,"The prophet’s family experience portrays Israel’s unfaithfulness and the Lord’s commitment to reclaim his people."],
      ["Israel’s guilt and the failure of leadership","4–7",4,7,"Priests, people and rulers are charged with ignorance, injustice, idolatry and unreliable alliances."],
      ["Judgment on false security","8–10",8,10,"The people’s worship and political choices are exposed as false sources of security and will bring judgment."],
      ["The Lord’s compassion and the call to return","11–14",11,14,"God’s fatherly love is set beside Israel’s rebellion, and the book ends with an invitation to return and be healed."]
    ]),
  "Joel": book("Minor prophet · Prophetic poetry",
    "Joel interprets a devastating locust plague as a summons to lament, repentance and renewed dependence on God. The promise of the Spirit and the day of the Lord widens the message toward judgment and hope for the nations.",
    "To call the community to heartfelt repentance and assure it of God’s mercy, the gift of the Spirit and final justice.",
    "The day of the Lord calls for repentance and brings both judgment and restoration.",
    ["Day of the Lord","Repentance","Mercy","The Spirit","Nations and restoration"], [
      ["The locust devastation and communal lament","1",1,1,"The plague devastates the land and becomes a call for the whole community to lament before God."],
      ["The day of the Lord and the promise of the Spirit","2",2,2,"The people are called to return wholeheartedly; God promises restoration and the outpouring of his Spirit."],
      ["Judgment of the nations and the Lord’s dwelling","3",3,3,"The nations are judged, while Judah and Jerusalem are promised security under the Lord’s presence."]
    ]),
  "Amos": book("Minor prophet · Prophetic poetry and visions",
    "Amos announces judgment against Israel and surrounding nations, with particular focus on injustice, exploitation and empty worship. Visions of judgment lead finally to a promise that God will restore David’s fallen house.",
    "To confront religious hypocrisy and social injustice and to warn that covenant privilege does not protect an unrepentant people from judgment.",
    "The Lord requires justice and righteousness rather than worship divorced from faithful living.",
    ["Justice and righteousness","Religious hypocrisy","Covenant accountability","Day of the Lord","Restoration"], [
      ["Judgment on the nations and Judah and Israel","1–2",1,2,"The Lord’s justice is announced against surrounding peoples and then against Judah and Israel."],
      ["Israel’s injustice and false confidence","3–6",3,6,"Israel’s privilege increases its accountability; exploitation, complacency and hollow worship are condemned."],
      ["Visions of judgment and a final promise","7–9",7,9,"A series of visions reveals the certainty of judgment, while the closing promise points to restoration."]
    ]),
  "Obadiah": book("Minor prophet · Prophetic oracle",
    "Obadiah is a short oracle against Edom for pride and violence toward Judah during Jerusalem’s calamity. It announces the reversal of Edom’s security and the coming day when the Lord’s kingdom will prevail.",
    "To warn against pride and hostility toward God’s people and affirm that the Lord judges nations and restores his purposes.",
    "Human pride and violence are brought down; the Lord’s kingdom endures.",
    ["Pride","Violence","Justice among nations","Day of the Lord","Kingdom of the Lord"], [
      ["Edom’s pride and coming downfall","1",1,1,"Edom’s confidence, betrayal and violence are exposed, and the day of the Lord is announced for the nations."]
    ]),
  "Jonah": book("Minor prophet · Narrative",
    "Jonah tells of a prophet who resists God’s commission to Nineveh, is rescued from the sea and finally sees the city repent. The story exposes the prophet’s resentment and the breadth of God’s compassion.",
    "To challenge narrow ideas of mercy and invite readers to share God’s concern for people beyond their own community.",
    "God’s compassion reaches even those whom his messenger would rather exclude.",
    ["Mercy","Repentance","Mission to the nations","Prophetic reluctance","God’s sovereignty"], [
      ["Jonah flees and is rescued","1–2",1,2,"Jonah runs from his commission, the storm reveals his disobedience and God preserves him in the great fish."],
      ["Nineveh repents and Jonah resists mercy","3–4",3,4,"Jonah proclaims judgment, Nineveh turns, and God questions the prophet’s anger at the city’s mercy."]
    ]),
  "Micah": book("Minor prophet · Prophetic poetry",
    "Micah addresses Samaria and Jerusalem, condemning leaders who exploit the people and announcing judgment on both kingdoms. The book also promises a future ruler, restored remnant and a life shaped by justice, mercy and humility.",
    "To expose injustice and corrupt leadership, warn of judgment and point to the hope of restoration under God’s promised ruler.",
    "The Lord calls his people to justice, covenant love and humble fellowship with him.",
    ["Justice","Leadership","Judgment and hope","Promised ruler","Mercy and forgiveness"], [
      ["Judgment on Samaria and Jerusalem","1–2",1,2,"The Lord comes in judgment against idolatry, land-grabbing and the abuse of vulnerable people."],
      ["Corrupt leaders and the promised ruler","3–5",3,5,"False prophets and unjust rulers are condemned, while hope is placed in a ruler from Bethlehem and a restored remnant."],
      ["The Lord’s case and the hope of mercy","6–7",6,7,"God calls the people to covenant faithfulness; Micah laments corruption but ends by trusting God’s compassion."]
    ]),
  "Nahum": book("Minor prophet · Prophetic poetry",
    "Nahum announces the fall of Nineveh, capital of Assyria. The book portrays the Lord as both patient and powerful, judging cruelty and oppression while offering comfort to those threatened by imperial violence.",
    "To assure Judah that oppressive power is not beyond God’s judgment and that the Lord is a refuge for those who trust him.",
    "The Lord judges violent oppression and brings relief to those who seek refuge in him.",
    ["Divine justice","Judgment of empire","Refuge","Power and patience of God","Oppression"], [
      ["The Lord’s character and Nineveh’s coming fall","1",1,1,"The Lord is described as just and powerful, a refuge in trouble and the judge of his adversaries."],
      ["The siege and destruction of Nineveh","2",2,2,"Vivid battle imagery announces the collapse and plundering of the Assyrian capital."],
      ["The reasons for Nineveh’s judgment","3",3,3,"Nineveh’s violence, deceit and exploitation make its downfall deserved and unavoidable."]
    ]),
  "Habakkuk": book("Minor prophet · Dialogue and prayer",
    "Habakkuk brings difficult questions about violence, injustice and the use of Babylon as an instrument of judgment. The dialogue moves from protest to trust, ending with a prayer that celebrates God even when visible circumstances are bleak.",
    "To teach faithful waiting when God’s ways are difficult to understand and to affirm that pride will not endure while the righteous live by faithfulness.",
    "The righteous live by faithfulness while waiting for God’s justice.",
    ["Honest questioning","Justice","Faithfulness","Waiting","Joy in God"], [
      ["The prophet’s first complaint and God’s answer","1",1,1,"Habakkuk asks why injustice is tolerated and is startled by God’s announcement that Babylon will be used in judgment."],
      ["The second complaint and the woes against pride","2",2,2,"The prophet waits for God’s answer; the vision declares that the proud will fall and pronounces woes on oppression."],
      ["Prayer and trust amid uncertainty","3",3,3,"Habakkuk recalls God’s mighty acts and resolves to rejoice in the Lord even when harvest and livestock fail."]
    ]),
  "Zephaniah": book("Minor prophet · Prophetic poetry",
    "Zephaniah announces the day of the Lord against Judah and the nations. The message calls the people to seek humility and righteousness, then promises that God will preserve and rejoice over a purified remnant.",
    "To warn of coming judgment, summon Judah to seek the Lord and proclaim the joy of God’s future restoration.",
    "The day of the Lord humbles the proud and brings joy to a purified people.",
    ["Day of the Lord","Humility","Judgment of nations","Remnant","Restoration and joy"], [
      ["Judah’s coming judgment","1",1,1,"The day of the Lord is announced against idolatry, complacency and injustice in Judah."],
      ["A call to seek the Lord and judgment on nations","2",2,2,"The humble are urged to seek the Lord, and surrounding nations are warned of judgment."],
      ["Jerusalem’s purification and future joy","3",3,3,"Corrupt leadership is exposed, but God promises to gather, purify and rejoice over his people."]
    ]),
  "Haggai": book("Minor prophet · Prophetic exhortation",
    "Haggai addresses the returned community after the exile, challenging its neglect of the temple while its own houses receive attention. The prophet links renewed work with renewed priorities and gives hope through God’s presence and future purpose.",
    "To encourage the returned people to resume temple construction and order their priorities around the Lord’s presence.",
    "Put the Lord’s house and purposes first, trusting his presence and promise.",
    ["Priorities","Temple rebuilding","Obedience","God’s presence","Future hope"], [
      ["A call to rebuild the temple","1",1,1,"Haggai confronts the people’s misplaced priorities and they respond by beginning the work."],
      ["Encouragement, holiness and future promise","2",2,2,"The people are encouraged despite the temple’s modest appearance; God promises presence, blessing and future shaking."]
    ]),
  "Zechariah": book("Minor prophet · Visions and prophetic oracles",
    "Zechariah encourages the returned community through night visions, symbolic acts and later oracles. The book joins the immediate work of rebuilding the temple with wider hopes for cleansing, a humble king and the Lord’s final reign.",
    "To strengthen the returned community in its rebuilding work and direct its hope toward God’s cleansing, king and final victory.",
    "The Lord will restore his people, provide his appointed king and reign over all nations.",
    ["Temple restoration","Repentance","Priestly cleansing","Humble king","Final reign of God"], [
      ["Call to return and the night visions","1–6",1,6,"The people are called to return to the Lord, and visions portray judgment, cleansing and the completion of God’s work."],
      ["True fasting and the promise of Jerusalem’s restoration","7–8",7,8,"Questions about fasting lead to calls for justice and promises of renewed worship and peace."],
      ["The coming king and the shepherd","9–11",9,11,"A humble king brings hope, while the shepherd imagery exposes failed leadership and rejection."],
      ["Cleansing, conflict and the Lord’s universal reign","12–14",12,14,"Jerusalem is refined, a fountain for cleansing is opened and the Lord is proclaimed king over all the earth."]
    ]),
  "Malachi": book("Minor prophet · Prophetic disputations",
    "Malachi confronts post-exilic Judah over careless worship, priestly failure, injustice, unfaithfulness in marriage and neglect of tithes. The book closes by promising the day of the Lord and a messenger who prepares the way.",
    "To call the restored community back to sincere covenant loyalty and prepare it to wait faithfully for the Lord’s coming day.",
    "The Lord calls for honour, faithfulness and justice as his day approaches.",
    ["True worship","Covenant faithfulness","Justice","Giving","Day of the Lord"], [
      ["The Lord’s love and the failure of worship","1–2",1,2,"God’s covenant love is affirmed, while priests and people are confronted over dishonour, injustice and unfaithfulness."],
      ["The coming messenger and the day of the Lord","3–4",3,4,"A messenger prepares the way; the people are called to return, and the book ends with hope and warning."]
    ]),
  "Matthew": book("Gospel · Narrative and teaching",
    "Matthew presents Jesus as Messiah and King, bringing Israel’s story to fulfilment and teaching the way of the kingdom of heaven. Five major teaching collections are interwoven with accounts of Jesus’ ministry, death and resurrection.",
    "To show that Jesus fulfils Scripture, teaches with authority and commissions his disciples to make disciples among all nations.",
    "Jesus is the promised Messiah and King whose kingdom calls for obedient discipleship.",
    ["Messiah and fulfilment","Kingdom of heaven","Righteousness","Discipleship","Death and resurrection"], [
      ["The Messiah’s arrival and kingdom proclamation","1–4",1,4,"Jesus’ genealogy and birth fulfil Scripture; his baptism and testing prepare for the announcement of the kingdom."],
      ["The Sermon on the Mount","5–7",5,7,"Jesus describes kingdom righteousness, prayer, trust, relationships and obedience from the heart."],
      ["Authority, mission and response","8–10",8,10,"Miracles display Jesus’ authority, while the disciples are commissioned and warned about the cost of mission."],
      ["Kingdom parables and growing opposition","11–13",11,13,"Responses to Jesus divide; parables reveal the nature and growth of the kingdom."],
      ["The Messiah’s identity and the way of the cross","14–18",14,18,"Jesus feeds and heals, Peter confesses him as Messiah, and disciples are taught humility and care for one another."],
      ["The King enters Jerusalem and confronts the leaders","19–23",19,23,"Jesus teaches about the kingdom, enters Jerusalem and exposes the leaders’ rejection and hypocrisy."],
      ["The coming judgment and readiness","24–25",24,25,"Jesus teaches watchfulness, faithful service and the final separation associated with his coming."],
      ["The King’s death and resurrection commission","26–28",26,28,"Jesus shares the final meal, is crucified and raised, and commissions the disciples to make disciples of all nations."]
    ]),
  "Mark": book("Gospel · Fast-moving narrative",
    "Mark presents Jesus as the powerful Son of God and suffering Son of Man. The narrative moves quickly through his authority, the growing misunderstanding of his identity and the journey to the cross, where true discipleship is redefined.",
    "To proclaim who Jesus is through his actions and suffering and to call readers to follow him on the costly way of the cross.",
    "Jesus is the Son of God who serves and gives his life; his followers must take up the cross.",
    ["Authority of Jesus","Messianic identity","Suffering servant","Discipleship","Resurrection"], [
      ["Preparation and authority in Galilee","1–3",1,3,"John prepares the way, Jesus announces the kingdom and his teaching and healings reveal authority."],
      ["Parables, miracles and the disciples’ misunderstanding","4–8",4,8,"The kingdom is explained through parables and signs, while Jesus’ identity remains misunderstood until Peter’s confession."],
      ["The way of the cross and true discipleship","9–10",9,10,"Jesus teaches about suffering, service, humility and the cost of following him."],
      ["Jerusalem, conflict and teaching about the end","11–13",11,13,"Jesus enters Jerusalem, confronts the temple authorities and teaches watchfulness."],
      ["The cross and the empty tomb","14–16",14,16,"Jesus is betrayed, tried and crucified; the empty tomb announces his resurrection."]
    ]),
  "Luke": book("Gospel · Narrative and teaching",
    "Luke offers an orderly account of Jesus’ life and ministry, highlighting God’s salvation for the poor, outsiders and all peoples. The narrative moves from the birth narratives through Galilee and the journey to Jerusalem to the cross and resurrection.",
    "To provide a reliable account of Jesus and show that God’s promised salvation reaches beyond social and ethnic boundaries.",
    "Jesus brings God’s salvation and welcomes people who respond in faith.",
    ["Salvation for all","Holy Spirit","Prayer","Reversal and mercy","Discipleship"], [
      ["Birth announcements and preparation","1–4",1,4,"The births of John and Jesus are announced; Jesus is presented at the temple, baptised and tested before beginning ministry."],
      ["Jesus’ Galilean ministry","5–9",5,9,"Calling disciples, healings, teaching and the transfiguration reveal Jesus’ authority and identity."],
      ["The journey toward Jerusalem","10–19",10,19,"Teaching, parables and encounters emphasise mercy, repentance, prayer and the welcome of outsiders."],
      ["Jerusalem: teaching and conflict","20–21",20,21,"Jesus faces questions from leaders and teaches about the temple’s future and watchfulness."],
      ["The final meal, death and resurrection","22–24",22,24,"Jesus is betrayed, crucified and raised; the risen Lord opens Scripture and commissions witnesses."]
    ]),
  "John": book("Gospel · Theological narrative",
    "John selects signs, conversations and extended teaching to reveal Jesus as the Word made flesh and the Son sent by the Father. Belief, life, light, truth and love recur as the narrative moves toward the cross and resurrection.",
    "To lead readers to believe that Jesus is the Messiah and Son of God and to receive life in his name.",
    "Jesus reveals the Father and gives life to those who believe in him.",
    ["Signs and belief","Word made flesh","Life and light","Love and abiding","Cross and resurrection"], [
      ["The Word and the first signs","1–4",1,4,"The prologue identifies Jesus as the Word; early disciples are called and signs reveal his glory."],
      ["Signs, conflict and the bread of life","5–10",5,10,"Healing and teaching provoke conflict as Jesus explains his identity and offers life as the bread and shepherd."],
      ["The raising of Lazarus and the decision to kill Jesus","11–12",11,12,"Lazarus is raised, opposition hardens and Jesus enters Jerusalem as the hour approaches."],
      ["The final teaching and prayer","13–17",13,17,"Jesus washes the disciples’ feet, teaches about love and abiding, promises the Spirit and prays for his people."],
      ["The arrest, crucifixion and resurrection","18–21",18,21,"Jesus is arrested and crucified, rises from the dead and restores Peter while commissioning his followers."]
    ]),
  "Acts": book("Historical narrative · Early church and mission",
    "Acts continues Luke’s account by tracing the witness of the risen Jesus through the Holy Spirit. The gospel moves from Jerusalem to Judea and Samaria and toward the wider Roman world, with Peter and Paul prominent in the story.",
    "To show how the Spirit empowers the church’s witness and how the gospel crosses geographical, cultural and social boundaries.",
    "The risen Jesus advances his mission through the Spirit-empowered witness of the church.",
    ["Holy Spirit","Witness","Church growth","Mission to the nations","Inclusion of Gentiles"], [
      ["The risen Jesus and witness in Jerusalem","1–7",1,7,"Jesus ascends, the Spirit comes at Pentecost and the apostles witness amid growth and opposition."],
      ["The gospel spreads through Judea and Samaria","8–12",8,12,"Persecution scatters believers, Philip serves Samaria and the Ethiopian, and Cornelius’ inclusion marks a turning point."],
      ["Paul’s missionary journeys","13–20",13,20,"The gospel is carried through Asia Minor and Greece; churches are formed and leaders are encouraged."],
      ["Paul’s journey to Rome","21–28",21,28,"Paul is arrested, testifies before authorities and travels to Rome, where he continues proclaiming the kingdom."]
    ]),
  "Romans": book("Pauline letter · Theology and practical instruction",
    "Romans presents Paul’s sustained explanation of the gospel, the righteousness of God, justification by faith, life in the Spirit, Israel’s place in God’s purposes and the shape of Christian community.",
    "To explain the gospel and its implications for Jews and Gentiles, and to establish a foundation for unified, faithful Christian living.",
    "God’s righteousness is revealed in the gospel and received through faith in Jesus Christ.",
    ["Sin and grace","Justification by faith","Life in the Spirit","Israel and the nations","Transformed community"], [
      ["The human problem and righteousness through faith","1–4",1,4,"All humanity is accountable to God, and righteousness is given through faith rather than works of the Law."],
      ["Peace with God and new life in Christ","5–8",5,8,"Christ brings reconciliation; believers are united with him and live by the Spirit in hope."],
      ["Israel and God’s purposes","9–11",9,11,"Paul wrestles with Israel’s response and explains God’s mercy and purpose for Jews and Gentiles."],
      ["The gospel lived in the community","12–16",12,16,"Believers are called to transformed service, mutual love, respect for conscience, unity and mission."]
    ]),
  "1 Corinthians": book("Pauline letter · Church correction and instruction",
    "First Corinthians addresses divisions and disorder in a gifted but immature church. Paul applies the cross-shaped gospel to leadership, sexuality, lawsuits, marriage, food, worship, spiritual gifts and the resurrection.",
    "To correct conduct and worship in the Corinthian church by bringing every issue under the lordship of Christ and the pattern of the cross.",
    "The cross and resurrection reshape the church into one holy, loving body.",
    ["Unity","Holiness","Love","Worship and spiritual gifts","Resurrection"], [
      ["Divisions and the wisdom of the cross","1–4",1,4,"Paul confronts factions and explains that Christian leadership is judged by the wisdom and power of the cross."],
      ["Sexual holiness and disputes","5–7",5,7,"The church must address serious immorality, disputes and questions about marriage and singleness."],
      ["Freedom, conscience and Christian example","8–10",8,10,"Knowledge and freedom must be governed by love and concern for others."],
      ["Order in worship and spiritual gifts","11–14",11,14,"The Lord’s Supper, spiritual gifts and gathered worship are ordered by unity, edification and love."],
      ["The resurrection and final matters","15–16",15,16,"Christ’s resurrection guarantees the believer’s hope; Paul concludes with practical instructions and encouragement."]
    ]),
  "2 Corinthians": book("Pauline letter · Ministry and reconciliation",
    "Second Corinthians is a personal defence and explanation of Paul’s ministry amid strained relations. It explores weakness and divine power, sincerity, generosity, reconciliation and the character of apostolic service.",
    "To restore trust between Paul and the church, explain the nature of gospel ministry and encourage generous participation in the work of grace.",
    "God’s power is displayed through weakness in the ministry of reconciliation.",
    ["Comfort in suffering","Integrity in ministry","New covenant","Generosity","Reconciliation"], [
      ["Comfort, integrity and reconciliation","1–7",1,7,"Paul explains his changed plans, the ministry of the new covenant and the appeal to be reconciled to God."],
      ["Generosity and the collection","8–9",8,9,"The churches are encouraged to give willingly and generously as an expression of grace."],
      ["Paul’s defence and strength in weakness","10–13",10,13,"Paul answers his critics, describes the marks of genuine ministry and boasts in weakness rather than status."]
    ]),
  "Galatians": book("Pauline letter · Gospel and freedom",
    "Galatians defends the truth that people are made right with God through faith in Christ, not by adopting the markers of the Mosaic Law. Paul then explains how freedom is lived through the Spirit and expressed in love.",
    "To protect the gospel of grace and show that Christian freedom produces Spirit-led love rather than legalism or self-indulgence.",
    "People are justified through faith in Christ and live as God’s children by the Spirit.",
    ["Justification by faith","Freedom in Christ","Promise and Law","The Spirit","Love and new creation"], [
      ["Paul’s gospel and apostolic calling","1–2",1,2,"Paul explains the origin of his gospel and defends the truth that justification is through faith in Christ."],
      ["Promise, faith and the purpose of the Law","3–4",3,4,"The promise to Abraham and the work of Christ show that believers are children and heirs by faith."],
      ["Freedom lived through the Spirit","5–6",5,6,"Christian freedom is expressed in love, life by the Spirit, bearing burdens and sowing to the Spirit."]
    ]),
  "Ephesians": book("Pauline letter · Church and Christian life",
    "Ephesians celebrates God’s saving plan in Christ, who unites Jews and Gentiles into one people. It moves from the blessings and identity of the church to the practical conduct, unity and spiritual resilience expected of that new humanity.",
    "To strengthen believers in their identity in Christ and encourage a united church whose life displays God’s reconciling purpose.",
    "God creates one new people in Christ and calls them to live in unity and holiness.",
    ["Grace and salvation","Unity in Christ","Church as Christ’s body","New life","Spiritual warfare"], [
      ["Blessings and the church’s new identity","1–3",1,3,"God’s plan in Christ, salvation by grace and reconciliation of Jews and Gentiles form one new people."],
      ["Walk worthy: unity, holiness and relationships","4–6",4,6,"The church is called to unity, maturity, transformed conduct, faithful relationships and spiritual endurance."]
    ]),
  "Philippians": book("Pauline letter · Joy and faithful partnership",
    "Philippians is a warm letter of gratitude and encouragement. Paul presents Christ’s humility as the pattern for unity, explains joy amid suffering and calls believers to steadfastness, contentment and partnership in the gospel.",
    "To thank the Philippians and encourage them to remain united, courageous and joyful in their shared life and mission.",
    "The mind of Christ shapes joyful, humble and steadfast gospel partnership.",
    ["Joy","Humility","Unity","Gospel partnership","Contentment"], [
      ["Gospel partnership and courageous witness","1",1,1,"Paul thanks the church and explains how his imprisonment advances the gospel."],
      ["Christ’s humility and the call to unity","2",2,2,"The example of Christ’s self-humbling shapes the church’s unity and faithful service."],
      ["Knowing Christ and pressing toward the goal","3",3,3,"Paul rejects confidence in status and pursues the surpassing worth of knowing Christ."],
      ["Steadfastness, joy and contentment","4",4,4,"The church is urged to rejoice, reconcile, pray and practise contentment in Christ."]
    ]),
  "Colossians": book("Pauline letter · Supremacy of Christ",
    "Colossians proclaims the supremacy and sufficiency of Christ against teaching that would add other powers, practices or spiritual intermediaries to him. It then describes the new life and relationships that flow from belonging to Christ.",
    "To ground the church in the fullness of Christ and guard it against teaching that diminishes his supremacy or redirects its trust.",
    "Christ is supreme over creation and redemption; believers are complete in him.",
    ["Supremacy of Christ","New life","Reconciliation","Freedom from deceptive teaching","Christian relationships"], [
      ["Christ’s supremacy and Paul’s ministry","1",1,1,"Christ is the image of God and the agent of creation and reconciliation; Paul serves the revealed mystery."],
      ["Fullness in Christ and warning against error","2",2,2,"Believers are complete in Christ and must not be taken captive by deceptive additions."],
      ["The new life and household relationships","3–4",3,4,"The church is called to put away the old life, practise love and gratitude and live wisely toward outsiders."]
    ]),
  "1 Thessalonians": book("Pauline letter · Encouragement and hope",
    "First Thessalonians thanks a young church for its faith under pressure. Paul recalls his ministry, encourages holy living and addresses questions about believers who have died before the Lord’s return.",
    "To strengthen a persecuted young church in faith, love and hope while clarifying the comfort of Christ’s return.",
    "Faithful Christian life is sustained by hope in the returning Lord.",
    ["Faith, love and hope","Perseverance","Holiness","Brotherly love","Return of Christ"], [
      ["Thanksgiving and the example of the church","1–3",1,3,"Paul celebrates the church’s faith, recalls his ministry and expresses his longing to see them strengthened."],
      ["Holy living and the hope of Christ’s return","4–5",4,5,"Practical holiness and mutual love are encouraged, and the resurrection hope comforts believers awaiting Christ."]
    ]),
  "2 Thessalonians": book("Pauline letter · Endurance and the day of the Lord",
    "Second Thessalonians encourages believers under persecution and corrects confusion about the day of the Lord. Paul also addresses disorderly conduct and calls the church to steady work and perseverance.",
    "To reassure the church about God’s justice, correct misunderstandings concerning the Lord’s day and encourage responsible perseverance.",
    "Stand firm in the truth and live responsibly while awaiting the Lord’s coming.",
    ["Perseverance","Divine justice","Day of the Lord","Discernment","Responsible work"], [
      ["Encouragement amid persecution","1",1,1,"Paul assures the church that God sees their suffering and will bring righteous judgment and relief."],
      ["The day of the Lord and steadfastness","2",2,2,"Confusion about the day is corrected, and believers are urged to hold firmly to apostolic teaching."],
      ["Prayer, work and orderly living","3",3,3,"Paul asks for prayer and addresses idleness, calling the church to work quietly and do good."]
    ]),
  "1 Timothy": book("Pastoral letter · Church order and leadership",
    "First Timothy gives instructions for the life and leadership of the church. It addresses false teaching, public worship, qualifications for overseers and deacons, care for different groups and the responsible use of resources.",
    "To guide Timothy in maintaining sound teaching and orderly, godly life in the household of God.",
    "The church of the living God must be ordered by sound teaching and godly character.",
    ["Sound doctrine","Leadership qualifications","Prayer and worship","Pastoral care","Stewardship"], [
      ["Guarding the gospel and prayer in the church","1–2",1,2,"Timothy is charged to confront false teaching, and the church is instructed in prayer and public worship."],
      ["Leaders and the household of God","3",3,3,"Qualifications for overseers and deacons describe the character needed to serve the church."],
      ["Training in godliness and pastoral conduct","4–6",4,6,"Timothy is urged to teach faithfully, care for different groups, confront error and handle wealth responsibly."]
    ]),
  "2 Timothy": book("Pastoral letter · Endurance and Scripture",
    "Second Timothy is Paul’s deeply personal charge to remain faithful in ministry. He urges Timothy to endure hardship, guard the gospel, continue in Scripture and preach the word with patience.",
    "To encourage faithful gospel ministry and perseverance in the face of suffering, opposition and Paul’s approaching death.",
    "Guard the gospel and proclaim God’s word with endurance.",
    ["Faithful stewardship","Suffering","Scripture","Sound teaching","Perseverance"], [
      ["Guard the gift and endure hardship","1–2",1,2,"Timothy is urged to rekindle his gift, guard the gospel and entrust teaching to faithful people."],
      ["Scripture, false teachers and the final charge","3–4",3,4,"The authority of Scripture is affirmed and Timothy is charged to preach the word and fulfil his ministry."]
    ]),
  "Titus": book("Pastoral letter · Church leadership and good works",
    "Titus instructs a church leader on appointing elders, correcting false teaching and teaching different groups to live with integrity. The letter connects the grace of God with a life marked by good works.",
    "To establish healthy churches in Crete where sound teaching produces godly character and visible service.",
    "Saving grace trains God’s people to live upright and eager for good works.",
    ["Sound doctrine","Eldership","Grace and renewal","Good works","Public witness"], [
      ["Elders and the correction of false teaching","1",1,1,"Titus is to appoint qualified elders and confront teaching that disrupts households and faith."],
      ["Sound teaching for the whole community","2",2,2,"Different groups are taught self-control and integrity, grounded in the saving grace of God."],
      ["Grace, renewal and good works","3",3,3,"Believers are called to good citizenship, humility and service because God saves by mercy and renews by the Spirit."]
    ]),
  "Philemon": book("Pauline letter · Personal appeal",
    "Philemon is a personal appeal concerning Onesimus, a formerly enslaved person who has become a Christian brother. Paul asks Philemon to receive him in a way transformed by the gospel and Christian fellowship.",
    "To show how the gospel reshapes relationships and calls believers to receive one another in love and equality before Christ.",
    "Christian fellowship transforms how people receive and treat one another.",
    ["Forgiveness","Reconciliation","Christian brotherhood","Love","Gospel-shaped relationships"], [
      ["Thanksgiving, appeal and reconciliation","1",1,1,"Paul appeals for Onesimus to be welcomed not merely as a servant but as a beloved brother in Christ."]
    ]),
  "Hebrews": book("General letter · Sermon and exhortation",
    "Hebrews presents Jesus as the final and superior revelation of God, greater than angels and Moses and the true high priest whose once-for-all offering establishes the new covenant. It repeatedly warns readers not to turn back and calls them to persevering faith.",
    "To strengthen believers to hold fast to Christ by explaining the sufficiency of his person, priesthood and sacrifice.",
    "Jesus is the sufficient High Priest and mediator of the better covenant.",
    ["Supremacy of Christ","High priesthood","New covenant","Once-for-all sacrifice","Persevering faith"], [
      ["The Son’s superiority and the call to listen","1–4",1,4,"The Son is greater than angels and Moses; readers are warned against drifting and invited to enter God’s rest."],
      ["Jesus the High Priest and the promise of maturity","5–7",5,7,"Christ’s priesthood is explored through Melchizedek, and readers are urged to mature."],
      ["The new covenant and Christ’s perfect sacrifice","8–10",8,10,"The better covenant and once-for-all offering provide cleansing and access to God."],
      ["Faith, endurance and practical exhortation","11–13",11,13,"Examples of faith encourage endurance, while the closing chapters call for holiness, love and steadfast worship."]
    ]),
  "James": book("General letter · Practical wisdom",
    "James applies biblical wisdom to the life of believers under pressure. It addresses trials, speech, partiality, works, conflict, wealth, patience and prayer, insisting that genuine faith becomes visible in conduct.",
    "To call believers to mature, consistent faith that is heard in speech and seen in practical love and obedience.",
    "Living faith is demonstrated through wisdom, mercy and obedient action.",
    ["Trials and perseverance","Hearing and doing","Speech","Justice and mercy","Prayer"], [
      ["Trials, wisdom and doing the word","1",1,1,"Believers are called to perseverance, wisdom and practical obedience rather than hearing without action."],
      ["Faith without partiality","2",2,2,"The church must reject favouritism and show that genuine faith works through mercy and action."],
      ["The tongue and heavenly wisdom","3",3,3,"Speech is powerful and must be governed by wisdom that is pure, peaceable and sincere."],
      ["Conflict, humility and dependence on God","4",4,4,"Worldly desires and pride are confronted through repentance, humility and submission to God."],
      ["Wealth, patience and prayer","5",5,5,"The rich are warned, the suffering are called to patience, and the community is instructed in prayer and restoration."]
    ]),
  "1 Peter": book("General letter · Hope under suffering",
    "First Peter encourages Christians facing hostility and social pressure. It grounds their identity in God’s mercy and living hope and calls them to holiness, honourable conduct and faithful endurance after the pattern of Christ.",
    "To strengthen believers to live as God’s holy people and witness with hope and integrity amid suffering.",
    "A living hope in Christ sustains holy conduct and faithful endurance.",
    ["Living hope","Holiness","Exile identity","Suffering and witness","Christ’s example"], [
      ["Living hope and a holy identity","1–2",1,2,"Believers are born again to a living hope and called to holiness as God’s chosen people."],
      ["Faithful conduct in relationships and suffering","3–4",3,4,"Household and public conduct should honour God; suffering for doing good is interpreted through Christ."],
      ["Shepherding and steadfast resistance","5",5,5,"Elders are charged to shepherd willingly, and all believers are urged to humility and steadfastness."]
    ]),
  "2 Peter": book("General letter · Knowledge and discernment",
    "Second Peter calls believers to grow in godly character and remember the apostolic witness. It warns against destructive teachers and addresses scepticism about the promised return of Christ.",
    "To strengthen believers in knowledge and holiness, expose corrupt teaching and reaffirm the certainty of the Lord’s coming.",
    "Grow in Christlike character and remain steadfast in the sure promise of the Lord.",
    ["Growth in godliness","Apostolic witness","False teachers","Judgment","The day of the Lord"], [
      ["Growth and the trustworthy apostolic testimony","1",1,1,"Believers are called to add virtue to faith and remember the apostolic witness and prophetic word."],
      ["Warning against destructive teachers","2",2,2,"False teachers are exposed through their conduct and their certain judgment."],
      ["The promised coming and holy living","3",3,3,"The delay of the Lord’s coming is explained through divine patience, and believers are urged to live in holiness."]
    ]),
  "1 John": book("General letter · Assurance and discernment",
    "First John gives tests of genuine fellowship with God, emphasising right belief about Jesus, obedience to God’s commands and love for fellow believers. Its repeated themes provide assurance while exposing false claims.",
    "To give believers assurance of eternal life and help them discern truth from deception through faith, obedience and love.",
    "Those who know God believe in his Son, walk in the light and love one another.",
    ["Assurance","Light and truth","Confession and forgiveness","Love","Discernment"], [
      ["Walking in the light and confessing sin","1–2",1,2,"Fellowship with God is marked by truth, confession, obedience and love rather than claims without conduct."],
      ["Children of God and testing the spirits","3–4",3,4,"God’s children practise righteousness and love; the spirits are tested by their confession of Jesus Christ."],
      ["Faith, testimony and assurance","5",5,5,"Faith in the Son gives life and confidence in prayer; believers are warned against idols."]
    ]),
  "2 John": book("General letter · Truth and love",
    "Second John briefly holds together love and truth, warning the church not to support teachers who deny the truth about Jesus. Christian hospitality must be guided by discernment.",
    "To encourage faithful love while protecting the community from teaching that undermines the truth about Christ.",
    "Walk in love and remain within the teaching of Christ.",
    ["Truth","Love","Obedience","Discernment","Faithful hospitality"], [
      ["Walking in truth and guarding the teaching of Christ","1",1,1,"The church is urged to love one another, reject deceivers and practise hospitality with discernment."]
    ]),
  "3 John": book("General letter · Hospitality and leadership",
    "Third John commends Gaius for generous hospitality, contrasts him with Diotrephes’ self-serving leadership and recommends Demetrius. The letter highlights the importance of supporting faithful workers.",
    "To commend hospitality in support of gospel mission and expose leadership that obstructs faithful service.",
    "Receive and support faithful workers while rejecting self-serving leadership.",
    ["Hospitality","Truth","Mission partnership","Leadership","Good testimony"], [
      ["Gaius, Diotrephes and Demetrius","1",1,1,"Gaius is praised for welcoming workers, Diotrephes is criticised for self-promotion and Demetrius is commended."]
    ]),
  "Jude": book("General letter · Warning and perseverance",
    "Jude warns the church about corrupt teachers who distort grace and reject authority. Using examples of judgment and images from Israel’s history, the letter urges believers to contend for the faith while showing mercy with discernment.",
    "To call the church to defend the apostolic faith, recognise destructive teaching and remain rooted in God’s keeping power.",
    "Contend for the faith and remain in God’s love while awaiting Christ’s mercy.",
    ["Contending for the faith","False teaching","Judgment","Mercy and discernment","God’s keeping power"], [
      ["The danger of false teachers","1–16",1,1,"Jude identifies the intruders, recalls examples of judgment and describes their destructive conduct."],
      ["Remember, persevere and show mercy","1",1,1,"Believers are urged to remember apostolic warnings, build themselves up in faith and show discerning mercy."]
    ]),
  "Revelation": book("Apocalyptic prophecy · Letters and visions",
    "Revelation uses visions, symbols, worship scenes and prophetic letters to unveil the conflict between God’s kingdom and the forces opposed to it. The book calls the churches to faithful witness and portrays judgment, Christ’s victory and the new creation.",
    "To strengthen churches facing pressure and compromise by revealing God’s sovereignty, the Lamb’s victory and the sure hope of renewed creation.",
    "The Lamb reigns; evil will be judged and God will dwell with his renewed people.",
    ["The risen Christ","Faithful witness","Worship and sovereignty","Judgment of evil","New creation"], [
      ["The risen Christ and the seven churches","1–3",1,3,"John sees the glorified Christ and receives messages calling seven churches to repentance, endurance and faithfulness."],
      ["The throne, the Lamb and the opening of the seals","4–5",4,5,"Heavenly worship centres on the Creator and the slain Lamb, who is worthy to open the scroll."],
      ["Seals, trumpets and the witness of God’s people","6–11",6,11,"Judgment unfolds through seals and trumpets while God preserves and commissions witnesses."],
      ["The woman, the dragon and the beasts","12–14",12,14,"The conflict behind earthly persecution is revealed, and God’s people are called to patient faithfulness."],
      ["Bowls of wrath and the fall of Babylon","15–18",15,18,"The final plagues expose the corruption of Babylon and announce the fall of the oppressive world system."],
      ["The victory of Christ and final judgment","19–20",19,20,"Christ defeats his enemies, evil is finally judged and the dead stand before God."],
      ["The new creation and final invitation","21–22",21,22,"The new heaven and earth, the New Jerusalem and the river of life complete the vision; the book closes with invitation and promise."]
    ])
});

export function getBibleBookOverview(name) {
  return BIBLE_BOOK_OVERVIEWS[String(name || '')];
}
