"""Builds js/bank.js: extra accepted answers for js/questions.js, plus whole questions made from data.

Sources (download first; see README): dariusk/corpora (CC0), Princeton WordNet via nltk, and the npm packages
all-the-cities (GeoNames, CC BY), world-countries, pokemon and an-array-of-english-words. Rarity is estimated
from how often each phrase is used in English, with the wordfreq package.
Usage: python -I tools/build_bank.py DATA_DIR
"""
import collections, json, math, os, re, subprocess, sys, unicodedata
D = os.path.abspath(sys.argv[1]); ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import nltk
nltk.data.path = [D + '/nd']
from nltk.corpus import wordnet as wn
from wordfreq import zipf_frequency
C = D + '/corpora-master/data/'
load = lambda f: json.load(open(C + f + '.json'))
def node(js, cwd=ROOT):
    return json.loads(subprocess.run(['node', '-e', js], cwd=cwd, capture_output=True, text=True, check=True).stdout)

def fold(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
def key(s):
    k = re.sub(r'[^a-z0-9]+', ' ', fold(s.lower()).replace("'", '').replace('’', '').replace('.', '')).strip()
    k = re.sub(r'^(the|a|an) (?=\S)', '', k).replace(' ', '')
    return re.sub(r's$', '', k) if len(k) > 3 else k
def freq(s): return zipf_frequency(s, 'en')
def clean(s):
    s = fold(s).replace('_', ' ').replace(',', ' ').replace('=', ' ')
    return re.sub(r'\s+', ' ', re.sub(r'\([^)]*\)', '', s)).strip()

def hyp(names, stop=(), instances=True):
    todo = [wn.synset(n) for n in names]; stop = {wn.synset(s) for s in stop}; seen = set(); out = []
    while todo:
        s = todo.pop()
        if s in seen or s in stop: continue
        seen.add(s)
        if s.name() not in names: out.append([l.replace('_', ' ') for l in s.lemma_names()])
        todo += s.hyponyms() + (s.instance_hyponyms() if instances else [])
    return out

W = lambda *n, **k: hyp(n, **k)
L = lambda xs: [[x] for x in xs]
corp = lambda f, k: L(load(f)[k])
flat = lambda o: [x for v in (o.values() if isinstance(o, dict) else o) for x in (flat(v) if isinstance(v, (dict, list)) else [v])] + (list(o) if isinstance(o, dict) else [])
birds = [b for f in load('animals/birds_north_america')['birds'] for b in f['members']]
EXTRA = {
 'Name a river': lambda: W('river.n.01', 'stream.n.01') + L(r['name'] for r in load('geography/rivers')['rivers']),
 'Name an island or island group': lambda: W('island.n.01', 'archipelago.n.01'),
 'Name a mountain or volcano': lambda: W('mountain.n.01', 'volcano.n.02', 'mountain_peak.n.01'),
 'Name a bone in the human body': lambda: W('bone.n.01'),
 'Name an organ or gland in the human body': lambda: W('gland.n.01', 'internal_organ.n.01', 'sense_organ.n.01', 'reproductive_organ.n.01'),
 'Name a dog breed': lambda: W('dog.n.01') + corp('animals/dogs', 'dogs'),
 'Name a sea creature': lambda: W('fish.n.01', 'aquatic_mammal.n.01', 'crustacean.n.01', 'mollusk.n.01', 'echinoderm.n.01', 'coelenterate.n.01', 'seabird.n.01', 'sea_turtle.n.01', 'sea_snake.n.01', 'ctenophore.n.01', 'sponge.n.04'),
 'Name a bird': lambda: W('bird.n.01') + L(birds) + L(b.replace('-', ' ') for b in birds) + L(re.split(r'[ -]', b)[-1] for b in birds),
 'Name a mammal': lambda: W('mammal.n.01', stop=['homo.n.02', 'dog.n.01']) + W('dog.n.01') + W('horse.n.01'),
 'Name a fruit': lambda: W('edible_fruit.n.01') + corp('foods/fruits', 'fruits') + W('berry.n.01'),
 'Name a vegetable': lambda: W('vegetable.n.01', stop=['french_fries.n.01']) + L(clean(x if isinstance(x, str) else x.get('name', '')) for x in load('foods/vegetables')['vegetables']) + W('bean.n.01'),
 'Name a type of cheese': lambda: W('cheese.n.01') + corp('foods/curds', 'curds'),
 'Name a pasta shape': lambda: W('pasta.n.02'),
 'Name a herb or spice': lambda: W('herb.n.02', 'spice.n.02', 'flavorer.n.01', stop=['sauce.n.01', 'condiment.n.01', 'sweetening.n.01'] ) + corp('foods/herbs_n_spices', 'herbs') + corp('foods/herbs_n_spices', 'spices'),
 'Name a type of bread': lambda: W('bread.n.01', 'bun.n.01', 'quick_bread.n.01') + corp('foods/breads_and_pastries', 'breads'),
 'Name an alcoholic drink or cocktail': lambda: W('alcohol.n.01') + corp('foods/iba_cocktails', 'cocktails') + L(x['name'] if isinstance(x, dict) else x for x in flat(load('foods/beer_styles')) if isinstance(x, (str, dict)) and len(x) < 40),
 'Name a sport': lambda: W('sport.n.01', stop=['funambulism.n.01']) + corp('sports/sports', 'sports') + W('outdoor_game.n.01', 'athletic_game.n.01'),
 'Name a musical instrument': lambda: W('musical_instrument.n.01') + corp('music/instruments', 'instruments'),
 'Name a color': lambda: W('chromatic_color.n.01', 'achromatic_color.n.01') + L(x['name'] for x in load('colors/wikipedia')) + L(x['color'] for x in load('colors/xkcd')['colors']) + L(x['color'] for x in load('colors/crayola')['colors']),
 'Name a Greek or Roman god or goddess': lambda: W('greek_deity.n.01', 'roman_deity.n.01') + L(flat(load('mythology/greek_gods'))) + L(flat(load('mythology/roman_deities'))) + L(flat(load('mythology/greek_titans'))),
 'Name a language': lambda: W('natural_language.n.01') + W('artificial_language.n.01', stop=['programming_language.n.01']),
 'Name a mythical creature': lambda: W('mythical_being.n.01', 'imaginary_being.n.01', stop=['deity.n.01']) + corp('mythology/monsters', 'names') + L(flat(load('mythology/greek_monsters'))),
 'Name a job': lambda: W('worker.n.01', 'professional.n.01', 'skilled_worker.n.01', 'entertainer.n.01', 'official.n.01', 'leader.n.01', 'creator.n.02', 'scientist.n.01', 'athlete.n.01', 'businessperson.n.01', 'serviceman.n.01', instances=False) + corp('humans/occupations', 'occupations') + L(flat(load('humans/obsolete-occupations'))),
 'Name an item of clothing': lambda: W('clothing.n.01', 'footwear.n.02', 'headdress.n.01') + corp('objects/clothing', 'clothes'),
 'Name a programming language': lambda: L(load('technology/programming_languages')),
 'Name a board game or card game': lambda: W('board_game.n.01', 'card_game.n.01', 'table_game.n.01') + corp('games/board_games', 'games'),
 'Name an ocean or sea': lambda: L(x['name'] for x in load('geography/oceans')['oceans'] + load('geography/oceans')['seas']) + W('sea.n.01', 'ocean.n.01'),
 'Name a desert': lambda: W('desert.n.01'),
 'Name a lake': lambda: W('lake.n.01'),
 'Name a dinosaur or other prehistoric reptile': lambda: corp('animals/dinosaurs', 'dinosaurs') + W('dinosaur.n.01', 'pterosaur.n.01', 'ichthyosaur.n.01', 'plesiosaur.n.01', 'therapsid.n.01'),
 'Name a gemstone or crystal': lambda: corp('materials/gemstones', 'gemstones') + W('mineral.n.01') + corp('materials/decorative-stones', 'decorative-stones') if 'decorative-stones' in load('materials/decorative-stones') else corp('materials/gemstones', 'gemstones') + W('mineral.n.01'),
 'Name a type of tree': lambda: W('tree.n.01'),
 'Name a flower': lambda: W('flower.n.01') + L(load('plants/flowers')['flowers']) + W('rose.n.01', 'orchid.n.01', 'composite.n.02', 'liliaceous_plant.n.01', 'iridaceous_plant.n.01', 'poppy.n.01'),
 'Name an insect': lambda: W('insect.n.01', 'larva.n.01'),
 'Name a reptile or amphibian': lambda: W('reptile.n.01', 'amphibian.n.03') + corp('animals/dinosaurs', 'dinosaurs'),
 'Name a type of fish': lambda: W('fish.n.01', 'fish.n.02'),
 'Name a cat breed': lambda: W('domestic_cat.n.01') + corp('animals/cats', 'cats'),
 'Name a disease or medical condition': lambda: W('disease.n.01', 'illness.n.01', 'infection.n.01', 'mental_disorder.n.01', 'injury.n.01', 'syndrome.n.01', 'pain.n.02', 'inflammation.n.01', 'ailment.n.01', 'disorder.n.01', 'disability.n.01') + L(flat(load('medicine/diseases'))) + L(flat(load('medicine/infectious_diseases'))) + L(flat(load('medicine/cancer'))),
 'Name a part of the human body you can see from outside': lambda: [],
 'Name a unit of measurement': lambda: W('unit_of_measurement.n.01', stop=['monetary_unit.n.01']),
 'Name a nut or seed you can eat': lambda: W('edible_nut.n.01', 'edible_seed.n.01'),
 'Name a type of soup or stew': lambda: W('soup.n.01', 'stew.n.02'),
 'Name a dessert or cake': lambda: W('dessert.n.01', 'cake.n.03', 'pie.n.01', 'pastry.n.02', 'cookie.n.01', 'candy.n.01', 'pudding.n.03', 'frozen_dessert.n.01'),
 'Name a sauce, dip or condiment': lambda: W('sauce.n.01', 'condiment.n.01', 'dressing.n.01', 'spread.n.05', 'dip.n.07' ) + corp('foods/condiments', 'condiments'),
 'Name a type of meat or a cut of it': lambda: W('meat.n.01', 'sausage.n.01') + corp('foods/sausages', 'sausages'),
 'Name a genre of music': lambda: corp('music/genres', 'genres') + W('music_genre.n.01'),
 'Name a type of dance': lambda: W('dance.n.03', 'dancing.n.01', 'social_dancing.n.01', 'stage_dancing.n.01', 'folk_dancing.n.01'),
 'Name a classical composer': lambda: W('composer.n.01'),
 'Name a car brand': lambda: corp('corporations/cars', 'cars'),
 'Name a famous painter': lambda: W('painter.n.01', 'old_master.n.01'),
 'Name an emotion or feeling': lambda: W('feeling.n.01') + L(flat(load('humans/moods')['moods'])),
 'Name a shape, flat or solid': lambda: W('plane_figure.n.01', 'solid.n.03', 'polyhedron.n.01'),
 'Name a piece of furniture': lambda: W('furniture.n.01'),
 'Name a tool': lambda: W('tool.n.01', 'edge_tool.n.01', 'hand_tool.n.01', 'power_tool.n.01', 'measuring_instrument.n.01'),
 'Name a weapon': lambda: W('weapon.n.01', 'weaponry.n.01', 'explosive_device.n.01') + L(flat(load('objects/premodern_weapons'))),
 'Name a fabric or textile': lambda: W('fabric.n.01') + corp('materials/fabrics', 'fabrics'),
 'Name a type of boat or ship': lambda: W('vessel.n.02', instances=False),
 'Name a type of hat or headwear': lambda: W('headdress.n.01', 'hat.n.01', 'cap.n.01', 'helmet.n.02'),
 'Name a type of shoe or footwear': lambda: W('footwear.n.01', 'footwear.n.02'),
 'Name a religion or belief system': lambda: L(flat(load('religion/religions'))) + W('religion.n.01', 'religion.n.02'),
 'Name a room in a house or building': lambda: W('room.n.01', instances=False) + L(flat(load('architecture/rooms'))),
 'Name a type of building': lambda: W('building.n.01', 'dwelling.n.01', 'place_of_worship.n.01', 'shop.n.01', 'house.n.01', instances=False),
 'Name a vehicle': lambda: W('vehicle.n.01', 'motor_vehicle.n.01', instances=False),
}


# Everyday answers the sources miss, as "tier: answer=alias, ..."
ALSO = {
 'Name a river': {2: 'Ganga=Ganges River', 3: 'Trinity,Brazos,Jhelum,Beas,Sutlej,Chenab,Ravi,Brahmani,Mahanadi,Tapti=Tapi,Sabarmati,Hooghly=Hugli,Cuyahoga,Chattahoochee,Suwannee,Raritan,American River,Russian River,San Joaquin,Klamath,Rogue,Deschutes,Des Moines,Illinois,Kentucky,Shenandoah,Rappahannock,Pecos,Nueces,Guadalupe,Los Angeles River=LA River,Swan,Yarra,Brisbane,Waikato,Dee,Don,Exe,Dart,Tamar,Tees,Wear,Aire,Irwell,Cherwell,Isis,Ribble', 4: 'Chambal,Betwa,Gomti,Kosi,Son,Gandak,Teesta=Tista,Barak,Musi,Pamba,Periyar,Tungabhadra=Tungabhadra River,Vaigai,Indravati,Luni,Cooum,Adyar,Mithi,Mula,Mutha,Bagmati'},
 'Name an island or island group': {2: 'Coney Island,Catalina=Catalina Island=Santa Catalina,Bahama Islands,Governors Island', 3: 'Andaman Islands=Andamans=Andaman and Nicobar=Andaman and Nicobar Islands,Lakshadweep,Block Island,Roosevelt Island,Hilton Head,Treasure Island,Angel Island,Whidbey,San Juan Islands,Mackinac=Mackinac Island,Sanibel,Captiva,Jekyll Island,Tybee,Amelia Island,Padre Island,Liberty Island,Tortuga,Roatan,Cozumel,Boracay,Palawan,Koh Samui,Phi Phi,Langkawi,Penang,Sentosa,Diu,Majuli,Miyajima,Lamu,Pemba,Mafia,Robben Island,Fraser Island,Kangaroo Island,Rottnest,Stewart Island,South Island,North Island,Big Island', 4: 'Elephanta,Nicobar=Nicobar Islands,Havelock,Srirangam,Hatteras,Assateague,Chincoteague,Mercer Island,Bainbridge,Orcas,Lopez'},
 'Name a mountain or volcano': {3: 'Mount Shasta=Mt Shasta,Mount Diablo,Nanda Devi,Mount Hood=Mt Hood,Mount Rainier=Mt Rainier,Half Dome,Mount Tamalpais=Mount Tam,Sugar Loaf=Sugarloaf Mountain,Stone Mountain', 4: 'Trishul,Kamet,Anamudi,Dodabetta,Mount Abu,Mission Peak,Mount Wilson,Mount Baldy=Mount San Antonio,San Jacinto,Mount Bachelor,Mount Adams,Mount Marcy,Clingmans Dome=Kuwohi,Longs Peak,Mauna Loa,Lassen Peak,Mount Saint Elias,Mount Foraker'},
 'Name a dog breed': {2: 'Mutt=Mixed breed=Mongrel,Doodle,Bernedoodle,Cavapoo,Miniature Poodle=Mini Poodle,Toy Poodle,Aussie,Spaniel,Retriever,Setter,Hound,Puggle,Maltipoo,Pomsky,Sheepadoodle,Mini Dachshund=Miniature Dachshund,Indie=Indian Pariah Dog=Pariah', 3: 'Aussiedoodle,Cavoodle,Yorkipoo,Shihpoo,Chiweenie,Jackapoo,Rajapalayam,Mudhol Hound,Chippiparai,American Bully,XL Bully,English Bulldog,American Staffordshire Terrier=Amstaff,Boykin Spaniel'},
 'Name a sport': {1: 'Formula One', 2: 'Bouldering,Free running,American football,Table football=Foosball,Crossfit,Rodeo,Drag racing,Bull riding,Bullfighting,Dance,Mini golf,Flag football', 3: 'Kho-kho,Carrom,Silambam,Dirt biking,Barrel racing,Color guard,Drumline,Axe throwing,Drone racing,Laser tag,Airsoft,Gymkhana'},
 'Name a musical instrument': {1: 'Vocals=Singing,Acoustic guitar,Grand piano', 2: 'Drum set=Drum kit,Upright piano,Boomwhackers=Boomwhacker,Hand bells,Launchpad,Beatbox=Beatboxing', 3: 'Bansuri,Mridangam,Ghatam,Shehnai,Nadaswaram,Harmonium,Dholak,Dhol,Tumbi,Ektara,Sarod,Rudra veena,Jal tarang,Morsing,Kanjira,Manjira'},
 'Name a job': {1: 'Prime minister,Uber driver=Lyft driver,Streamer=Twitch streamer,Baseball player,Football player=Soccer player=Footballer,Basketball player,Cashier,Delivery driver,Construction', 2: 'Product manager,Project manager,Content creator,Tiktoker,Web developer,App developer,IT support=IT,Cyber security analyst=Cybersecurity,AI engineer=Machine learning engineer,Mechanical engineer,Civil engineer,Electrical engineer,Chemical engineer,Aerospace engineer=Rocket scientist,Biomedical engineer,Teaching assistant,Substitute teacher,Math teacher,Science teacher,Preschool teacher,Nurse practitioner,Marketing manager,Human resources=HR,Entrepreneur=Business owner,Investor,Venture capitalist,Dog walker,Personal assistant,Wedding planner=Event planner,Dog trainer,Astrophysicist,Senator,Governor,Congressman=Congresswoman=Member of congress,King=Queen,Pope,Tax collector,Principal,Counselor,Crane operator,Store manager,Truck driver,Train driver,Racing driver,Pharmacy technician,Lab technician=Lab assistant,Researcher,Tech support,UX designer,Fashion designer,Web designer,Quant,Hedge fund manager,Financial advisor,Insurance agent,Prison guard,Sheriff,FBI agent,CIA agent,Bounty hunter,Barber,Nail technician=Manicurist,Swimming instructor,Ski instructor,Yoga instructor,Driving instructor,Music teacher,Rapper,Drummer,Guitarist,Pianist,DJ,Podcaster,Blogger,Vlogger,Game tester,Food blogger,Zumba instructor'},
 'Name an item of clothing': {1: 'Sports bra,Boxer briefs', 2: 'Tube top,Cargo shorts,Gym shorts,Jorts,Puffer=Puffer coat=Puffer vest,Zip up=Zip up hoodie,Long sleeve shirt,Button up=Button down,Denim shorts,Basketball shorts,Graphic tee,Rain jacket,Ski jacket,Snow pants,Ski mask,Swimming costume=Swimwear,Jersey,Lingerie,Diaper=Nappy,Mask,Bow', 3: 'Dupatta,Kurti,Sherwani,Churidar,Ghagra,Choli,Lungi,Nehru jacket'},
 'Name an alcoholic drink or cocktail': {1: 'White Claw,Bud Light=Budweiser,Corona,Guinness,Heineken,Shot,Jello shots,Red wine,White wine', 2: 'Smirnoff,Jack Daniels,Coors=Coors Light,Modelo,Miller=Miller Lite,Merlot,Chardonnay,Pinot Noir,Cabernet=Cabernet Sauvignon,Sauvignon Blanc,Pinot Grigio,Riesling,Hennessy,Patron,Bacardi,Captain Morgan,Malibu,Grey Goose,Titos=Titos Vodka,Four Loko,Rum punch=Punch,Vodka soda,Vodka cranberry,Vodka Red Bull,Jack and Coke,Vodka tonic,Vodka lemonade,Tequila shot,Dirty martini,Chocolate martini,Strawberry daiquiri,Frozen margarita,Sparkling wine,Stella Artois=Stella,Blue Moon,Pabst=PBR,Kingfisher,Absolut,Jim Beam,Johnnie Walker,Jameson,Fireball,Mikes Hard Lemonade=Hard lemonade,High Noon,Twisted Tea,Truly,Buzzball', 3: 'Shiraz=Syrah,Malbec,Zinfandel,Moscato,Rioja,Chianti,Bordeaux,Burgundy,Old Monk,Hypnotiq,Everclear,Peroni,Sapporo,Asahi,Tsingtao,Beaujolais,Lambrusco,Highball,Paloma'},
 'Name a type of cheese': {1: 'String', 2: 'Queso,Sharp cheddar=White cheddar,Mild cheddar,Mexican blend=Mexican,Pizza cheese,Nacho cheese,Shredded cheese,Parmigiano,Parm,Vegan cheese,Kraft singles=Cheese slice', 3: 'Smoked cheddar,Colby jack,Chhena,Kalari,Bandel'},
 'Name a pasta shape': {1: 'Mac and cheese', 2: 'Elbow'}, 'Name a type of bread': {1: 'Garlic naan,Wheat', 2: 'Hot dog bun,Texas toast,Wonder bread,Sliced bread=Loaf,Sandwich bread', 3: 'Pav,Rumali roti,Aloo paratha=Stuffed paratha,Phulka,Thepla,Missi roti,Naan bread'},
 'Name a vegetable': {1: 'Baby carrot,Red onion,Red pepper', 2: 'Baby corn,Snap pea,Bitter gourd,Bottle gourd=Lauki,Ladys finger,Drumstick', 3: 'Tinda,Ivy gourd=Tindora,Ridge gourd=Turai,Ash gourd,Snake gourd,Fenugreek leaves=Methi,Curry leaves'},
 'Name a mammal': {0: 'Cow,Monkey,Dolphin,Whale,Bat,Pig,Horse,Mouse', 1: 'Gorilla,Chimpanzee=Chimp,Sheep,Kangaroo,Blue whale,Orca=Killer whale,Seal,House cat', 2: 'Orangutan,Donkey,Walrus,Bull,Lamb,Baboon,Lemur,Manatee,Sea lion,Narwhal,Ox,Mule,Pony', 3: 'Mammoth=Woolly mammoth,Neanderthal,Sugar glider,Gibbon,Marmoset,Capuchin,Water buffalo'},
 'Name an insect': {2: 'Butterfly', 3: 'Murder hornet,June bug,Cicada'}, 'Name a flower': {1: 'Red rose'}, 'Name a type of tree': {2: 'Apple tree', 3: 'Gulmohar,Ashoka,Coast redwood,Sakura'},
 'Name a lake': {3: 'Shasta Lake=Lake Shasta,Lake Merritt,Donner Lake,Mono Lake,Clear Lake,Lake Berryessa,Lake Lanier,Lake Travis,Lake Norman,Lake of the Ozarks,Lake Washington,Lake Mendota,Lake Cayuga=Cayuga Lake,Seneca Lake,Folsom Lake,Lake Oroville,Lake Arrowhead,Big Bear Lake=Big Bear,Lake Sammamish,Emerald Lake,Peyto Lake', 4: 'Wular Lake=Wular,Nainital=Naini Lake,Pichola=Lake Pichola,Hussain Sagar,Ulsoor,Sambhar,Pulicat,Chandratal,Powai,Upvan,Fateh Sagar'},
 'Name a disease or medical condition': {1: 'Diabetes type 2=Diabetes type 1=Type 1 diabetes=Type 2 diabetes,Broken arm=Broken leg=Broken bone,Concussion,Brain tumor=Brain tumour=Tumor=Tumour,Fever,Cough', 2: 'Dyslexia,Color blindness=Colour blindness,Long Covid,High cholesterol,Blindness,Deafness,Bird flu=Avian flu,Hay fever,Sinus infection=Sinusitis,Ear infection,Tooth decay=Cavity=Cavities,Heartburn=Acid reflux=GERD,Headache,Stomach flu,Coma,Paralysis,Amnesia,Astigmatism,Nearsightedness=Myopia=Short sightedness,Sleep apnea=Sleep apnoea,Eating disorder=Bulimia,Back pain,UTI=Urinary tract infection,STD=STI', 3: 'PCOS,Long QT syndrome,Tennis elbow,Hemorrhoids=Piles,Kidney failure,Heart failure,Lactose intolerance'},
 'Name a part of the human body you can see from outside': {2: 'Pinky toe,Fingernails,Leg hair,Fist,Lap,Side,Scar,Eyeball,Butt cheek,Limb,Body', 3: 'Pointer finger=Pointer,Dewlap,Double chin,Goatee,Ankle bone,Vein,Six pack,Rear end=Rear=Backside,Upper lip,Lower lip'},
 'Name a unit of measurement': {1: 'lbs=lb,oz,Miles', 2: 'Kilometers per hour=Kph=Kmh,Square inch=Square inches,Square kilometer=Square mile,Cubic meter=Cubic foot=Cubic inch,mg,mm,Meters per second,Lightyear,Nanosecond', 3: 'Lakh,Crore,Tola,Bigha,Football field,Gigawatt,Milliwatt,Milliamp,Kilohertz,Megahertz=Gigahertz,Kilojoule,Kilonewton,Kilogram force'},
 'Name a type of soup or stew': {2: 'Corn soup=Corn,Tomato basil,Broccoli cheese,Cheese,Dumpling,Baked potato,Dal=Daal,Rice,Pumpkin,Garlic,Egg,Tofu,Manchow,Cup noodles,Curry,Rasam,Sambar=Sambhar,Mutton,Zucchini,Chicken and rice,Ramen noodles,Chicken pot pie,Meatball,Pepper'},
 'Name a dessert or cake': {1: 'Vanilla ice cream=Chocolate ice cream,Chocolate chip cookie=Chocolate chip cookies,Sugar cookie=Oatmeal cookie=Peanut butter cookie,Chocolate', 2: 'Fruit tart=Strawberry tart=Chocolate tart,Strawberry cheesecake,Candy,Gelatin,Chocolate pudding,Vanilla cake,Ice cream cake,Strawberry cake,Peach pie,Soft serve,Blondie,Chocolate pie,Acai bowl,Cookie dough,Tart,Dole Whip,Klondike bar,Twinkie,Banana pudding,Cotton candy=Candy floss,Fruit,Yogurt=Yoghurt,Caramel apple,Lemon bar,Rice Krispie treat=Rice krispies', 3: 'Kaju katli,Jalebi,Kaju barfi,Soan papdi,Modak,Rabri,Falooda,Puran poli,Dubai chocolate'},
 'Name a sauce, dip or condiment': {2: 'Chick-fil-A sauce,Pasta sauce=Spaghetti sauce=Tomato pasta sauce,Honey barbecue=Honey BBQ,Garlic butter,Lemon juice,Ranch dip,Caesar,Canes sauce=Raising Canes sauce,Sugar,Sweet chili,Sour cream and onion,Bean dip,Buffalo chicken dip,Artichoke dip,Taco sauce,Chipotle mayo=Spicy mayo,Marshmallow fluff,Cream cheese', 3: 'Yum yum sauce,Tamarind chutney=Imli chutney,Mint chutney=Green chutney,Coconut chutney,Schezwan sauce=Schezwan chutney,Achar=Mango pickle,Polynesian sauce'},
 'Name a type of meat or a cut of it': {2: 'Crab,Shrimp=Prawn,Lobster,Salmon,Tuna,Chicken nugget=Nuggets=Chicken tender,Chicken leg,Turkey breast,Ground turkey,Ground chicken,Beef burger,Pork ribs,Beef ribs,Chicken feet,Deli meat,Italian sausage,Breakfast sausage,Turkey bacon,Rotisserie chicken,Mystery meat,Human,Gyro=Shawarma=Doner,Carne asada,Carnitas,Al pastor,Barbacoa'},
 'Name a genre of music': {1: 'Rock music,Pop music', 2: 'Country pop,Pop rock,Indie pop,Indie rock,Alternative rock,Jazz fusion,Hip hop music,Orchestral=Orchestra,Bass,Rap rock,Christmas,Holiday,Kpop,Jpop,Electropop,Dance pop=Dance,Classic rock,Spanish,Mexican,African,Bedroom pop,Midwest emo,Carnatic,Hindustani,Video game,Lullaby=Lullabies,Nursery rhyme=Kids,Worship', 3: 'Plugg,Pluggnb,Jersey club,Rage,Jerk,Digicore,Slowcore,Bhajan,Filmi,Desi hip hop,Regional Mexican,Corridos tumbados,Dariacore'},
 'Name a type of dance': {2: 'Tap dancing,The robot,Hip hop dance,Fortnite dance=Default dance,TikTok dance=Renegade,Orange justice,Take the L,The griddy=Griddy,Chicken dance,Cupid shuffle,Cotton eye joe,Thriller,Latin,Ice dance,Aerial,Heel toe,Sprinkler,Stanky leg,Soulja boy,Single ladies'},
 'Name a famous painter': {3: 'Claude Oldenburg,Thomas Kinkade,Winston Churchill,George W Bush,Jim Carrey,Kaws,Shepard Fairey,Adolf Hitler'},
 'Name an emotion or feeling': {1: 'Sleepy,Scared', 2: 'Sick,Cold,Hot,Full,Good,Bad,Crazy,Funny,Lazy,Chill,Fine,Okay,Lovesick,Stupid,Hangry,Lost,Unhappy,Gay,Horny,Weird,Dizzy,Safe,Comfortable,Uncomfortable,Awkward,Energetic,Hyper,Eager,Loving,Caring,Kind,Free,Alone,Concerned,Joyous,Hopeless,Annoying,Fearful,Motivated,Desperate,Speechless,Pressured,Cringe'},
 'Name a piece of furniture': {1: 'TV=Television', 2: 'King size bed=Queen bed=King bed,Gaming chair,Gaming desk,Lawn chair,Kitchen table,Computer desk,Computer chair,Folding table,Pillow,Carpet,Counter,Curtain,Fridge,Vase,Clock,Bin,Shoe cabinet,Massage chair,Ping pong table,Pool table,La-Z-Boy,Floor lamp,Love sac=Lovesac,Bookshelves,Drawer,Couch bed,Chest freezer'},
 'Name a tool': {1: 'Phillips head screwdriver=Phillips screwdriver=Flathead screwdriver=Flathead,Tape', 2: 'Duct tape,Leatherman=Multitool=Multi-tool,Swiss army knife,Pen,Pencil,Wire cutter,Flashlight,Glue,Hoe,Ice pick,Lawn mower,Electric drill,Computer,Cordless drill,Pressure washer,Shop vac=Vacuum,Power saw,Garden shears,Magnifying glass,Microscope,Thermometer,Telescope,Scale,Mop,Bucket,Fork,Spoon,Spatula'},
 'Name a weapon': {1: 'AK,Fist=Fists,Gun', 2: 'M4A1,Bat,Rock=Stone,Stick,Brick,Chainsaw,Poison,Bullet,Laser,Light saber,Scythe,RPG launcher,Nunchuck,Crowbar,SMG,LMG,Pocket knife,Kitchen knife=Butcher knife,Frying pan,Sniper gun,Pellet gun,Hydrogen bomb,Air strike,Fighter jet,P90,Deagle,FN SCAR=Scar,Nerf gun,Water gun,Paintball gun,Biological weapon=Bioweapon,Chemical weapon,Laser gun,Mjolnir,Excalibur,Infinity gauntlet', 3: 'Gada,Talwar,Trishul,Vajra,Sudarshana Chakra,Brahmos,Lathi,Khanda,Kirpan'},
 'Name a fabric or textile': {2: 'Fake leather,Fur,Quilt,Wool blend,Latex,Carpet,Plush', 3: 'Khadi,Mulmul,Ikkat,Kantha,Chikankari,Zari,Kanchipuram silk=Kanjivaram'},
 'Name a type of boat or ship': {1: 'Cruise,Pirate', 2: 'Black Pearl,Mayflower,Bismarck,Noahs Ark,Canal,Rescue boat,Aircraft,Navy ship=Naval ship,Sail,Spaceship,Paper boat,Toy boat,Duck boat,Boat'},
 'Name a type of hat or headwear': {1: 'Baseball hat', 2: 'Bike helmet,Football helmet,Winter hat,Cat in the Hat=Cat in the hat hat,Birthday hat,Golf hat,Magician hat=Magic hat,Leprechaun hat,Sweatband,Do-rag,Elf hat,Propeller hat,Beach hat,Viking helmet,Christmas hat,Dad hat,Fitted,Firefighter helmet=Fireman hat,Wig,Hair bow,Cat ears,Mario hat', 3: 'Pagdi=Pagri=Safa,Topi'},
 'Name a type of shoe or footwear': {1: 'Nike=Nikes=Air Force 1=Air Forces', 2: 'Adidas,Heelys=Heelies,Skechers,New Balance,Puma,Reebok,Timberland=Timbs,Yeezy=Yeezys,Light up shoe=Light ups,Moon shoe,Track shoe=Track spikes,Volleyball shoe,Skate shoe,Flipflop,Leather boot,Rain shoe,Jesus sandal,Hey Dude,Slider,Toe sock,Leggings,Hoka,Asics,Chaco,Teva', 3: 'Louboutin,Manolo Blahnik,Jimmy Choo,Crampon'},
 'Name a martial art or combat sport': {1: 'UFC,Thai kickboxing', 2: 'Street fighting,Sword fighting,WWE=Pro wrestling,Sparring,Olympic wrestling,Slap fighting=Power slap,Shadow boxing', 3: 'Kushti,Gatka,Lathi'},
 'Name a room in a house or building': {1: 'Restroom=Bath,TV room', 2: 'Movie theater=Movie theatre=Theater,Kids room=Childs room,Prayer room=Pooja room=Puja room,Gaming room,Bonus room,Laundry,Stairs,Front room,Principals office,Patio,Terrace,Half bath,Hot tub room,Arcade,Exam room,Music studio,Janitors closet,Teachers lounge,Elevator,Secret room,Sleeping quarters,Bathroom stall,Reading room,Shower room=Shower,Pool,Roof'},
 'Name a type of building': {1: 'Grocery store', 2: 'Empire State Building,Burj Khalifa,Eiffel Tower,White House,Walmart,Target,McDonalds,Costco,Ikea,Taj Mahal,World Trade Center=Twin Towers,Big Ben,Buckingham Palace,Sears Tower=Willis Tower,Space Needle,Leaning Tower of Pisa=Tower of Pisa,Fast food restaurant=Fast food,High school=Elementary school=Middle school,Garage,Preschool=Daycare,Laundromat,Barber shop=Hair salon,Zoo,Amusement park,Dentist=Dental office,Doctors office,Business,Complex,Tree house,Dog house=Doghouse,Lego store,Pet store,Toy store,Clothing store,Shopping center,Department store,Car dealership,Recreation center=Rec center,Homeless shelter=Shelter,Chinese restaurant,Pizzeria,Music hall,Football stadium,Arcade,Vatican,Pentagon,Capitol building,Chrysler Building,Sydney Opera House'},
 'Name a vehicle': {1: 'Tesla,Bicycle', 2: 'Honda,Ford,Toyota,BMW,Lamborghini=Lambo,Ferrari,Cybertruck,Motorbike,Rollerblades,Party bus,Tour bus,Fire engine truck,Hummer,Private jet,Battleship,Aircraft carrier,Spacecraft,UFO,Horse,Auto rickshaw=Auto,Wheelbarrow,Shopping cart,Big rig=18 wheeler=Eighteen wheeler,Tesla Model 3,Mail truck,UPS truck,Amazon van,Swat van,Golf buggy,Kia,Mercedes,Audi,Dirtbike,Surfboard,Ripstik'},
 'Name a car brand': {1: 'Lambo', 2: 'Mercedes-AMG=AMG,Volkswagon,Chevorlet', 3: 'Mahindra,Ambassador,Waymo,Zoox,Rezvani,Slate,Scout'},
 'Name a currency, past or present': {0: 'USD,GBP', 1: 'INR,CAD,EUR,Cent=Penny,JPY', 2: 'Ethereum,Dogecoin,Crypto=Cryptocurrency,Quarter=Dime=Nickel,Pence,CNY,AUD', 3: 'Sesterce,Denarius,Shell,Robux,V-Bucks,Doubloon,Ducat,Florin,Farthing,Groat,Franc,Paisa,Anna'},
 'Name a soccer club that has played in the English Premier League': {0: 'Man U'},
}

BAD = re.compile(r'\b(nigger|negro|faggot|dyke|spic|kike|coon|retard|whore|slut|prostitute|raper?|cunt|fuck\w*|shit\w*|squaw|darky|chink|wop|dago|gook|paki|wetback|gypsy cab)\b', re.I)
ADULT = re.compile(r'\b(hooker|hustler|call girl|streetwalker|tart|tramp|bawd|cocotte|harlot|working girl|floozie)\b', re.I)
def okay(s): return 1 < len(s) <= 36 and not BAD.search(s) and not re.search(r'https?:|\d{4,}|[<>{}|\\]', s) and re.search(r'[a-z]', s, re.I)

questions = node("process.stdout.write(JSON.stringify(require('./js/questions.js').filter(q=>!q.built)))")
known = {q['prompt'] for q in questions}
for p in list(EXTRA) + [a for a in ALSO if 'currency' not in a]: assert p in known, p
out = {}
for q in questions:
    if q['prompt'] not in EXTRA and q['prompt'] not in ALSO: continue
    have = set(); means = []
    for line in q['tiers']:
        fs = []
        for part in line.split(','):
            names = [n.strip() for n in part.split('=')]; have |= {key(n) for n in names}; fs.append(max(freq(n) for n in names))
        means.append(sorted(fs)[len(fs) // 2])
    for i in range(1, 6): means[i] = min(means[i], means[i - 1])
    tiers = [[] for _ in range(6)]
    for t, line in ALSO.get(q['prompt'], {}).items():
        for part in line.split(','):
            fresh = [n for n in dict.fromkeys(x.strip() for x in part.split('=')) if key(n) not in have]
            if fresh: have |= {key(n) for n in fresh}; tiers[t].append('='.join(fresh))
    for group in EXTRA.get(q['prompt'], list)():
        names = []
        for n in map(clean, group):
            if q['prompt'] == 'Name a job' and ADULT.search(n): continue
            if okay(n) and key(n) and key(n) not in names: names.append(n)
        fresh = [n for n in dict.fromkeys(names) if key(n) not in have]
        if not fresh: continue
        # If another name for this thing is already listed, it still counts on its own, never as rarer than Reef.
        f = max(freq(n) for n in names)
        t = 5 if f < 1.2 else min(range(6), key=lambda i: abs(means[i] - f))
        t = max(1, min(t, 4 if f >= 1.2 else 5))
        if len(fresh) < len(names): t = min(t, 2)
        have |= {key(n) for n in fresh}; tiers[t].append('='.join(fresh))
    out[q['prompt']] = [','.join(t) for t in tiers]

# ---- whole questions made from data ----
full = []
def add(cat, prompt, tiers, extra=None, **o): full.append({'cat': cat, 'prompt': prompt, 'tiers': [','.join(t) for t in tiers], **({'extra': [','.join(t) for t in extra]} if extra else {}), **o})
NM = D + '/n'
cities = node("process.stdout.write(JSON.stringify(require('all-the-cities').filter(c=>['US','GB','IN','CA','AU','JP','DE'].includes(c.country)&&/^P/.test(c.featureCode)).map(c=>[c.name,c.population,c.country,c.featureCode])))".replace('process.stdout.write(', 'require("fs").writeFileSync("/dev/stdout",'), NM)
FAME = {
 'US': 'New York=New York City=NYC,Los Angeles=LA,Chicago,Miami,San Francisco=SF,Las Vegas=Vegas,Boston', 'GB': 'London,Manchester,Liverpool,Birmingham,Edinburgh',
 'IN': 'Mumbai=Bombay,Delhi=New Delhi,Bengaluru=Bangalore,Kolkata=Calcutta,Chennai=Madras', 'CA': 'Toronto,Vancouver,Montreal,Ottawa', 'AU': 'Sydney,Melbourne,Perth,Brisbane',
 'JP': 'Tokyo,Osaka,Kyoto,Hiroshima', 'DE': 'Berlin,Munich=Munchen=Muenchen,Hamburg,Frankfurt=Frankfurt am Main,Cologne=Koln=Koeln'}
ALIAS = {'IN': {'Pune': 'Poona', 'Varanasi': 'Benares=Banaras=Kashi', 'Mysore': 'Mysuru', 'Thiruvananthapuram': 'Trivandrum', 'Cochin': 'Kochi=Ernakulam', 'Vadodara': 'Baroda', 'Gurgaon': 'Gurugram', 'Prayagraj': 'Allahabad', 'Allahabad': 'Prayagraj', 'Visakhapatnam': 'Vizag', 'Mangalore': 'Mangaluru', 'Puducherry': 'Pondicherry', 'Panaji': 'Panjim=Goa', 'Kozhikode': 'Calicut', 'Tiruchirappalli': 'Trichy', 'Hubli': 'Hubballi', 'Belgaum': 'Belagavi', 'Shimla': 'Simla', 'Kanpur': 'Cawnpore', 'Guwahati': 'Gauhati'},
 'DE': {'Nurnberg': 'Nuremberg', 'Hannover': 'Hanover', 'Braunschweig': 'Brunswick'}, 'US': {'Washington, D.C.': 'Washington DC=DC=Washington', 'Saint Paul': 'St Paul', 'Philadelphia': 'Philly', 'San Francisco': 'SF', 'Honolulu': 'Honolulu City'}, 'GB': {'City of Westminster': 'Westminster', 'Kingston upon Hull': 'Hull', 'Newcastle upon Tyne': 'Newcastle'}}
NAME = {'US': ('the United States', [6e5, 2e5, 8e4, 3e4]), 'GB': ('the United Kingdom', [3e5, 1.4e5, 6e4, 2.5e4]), 'IN': ('India', [2e6, 8e5, 3e5, 1.2e5]), 'CA': ('Canada', [5e5, 1.5e5, 5e4, 1.5e4]), 'AU': ('Australia', [3e5, 9e4, 3e4, 8e3]), 'JP': ('Japan', [1e6, 4e5, 1.5e5, 6e4]), 'DE': ('Germany', [5e5, 2e5, 9e4, 4e4])}
for cc, (nm, cut) in NAME.items():
    seen = set(); tiers = [[p for p in FAME[cc].split(',')]] + [[] for _ in range(5)]; extra = [[] for _ in range(6)]
    for p in tiers[0]: seen |= {key(n) for n in p.split('=')}
    for name, pop, c, code in sorted((x for x in cities if x[2] == cc), key=lambda x: -x[1]):
        al = ALIAS.get(cc, {}).get(name); n = clean(name)
        names = [n] + (al.split('=') if al else [])
        if cc == 'JP' and n.endswith('-shi'): names = [n[:-4]]
        m = re.match(r'(St|Saint) (.+)', n)
        if m: names.append(('Saint ' if m[1] == 'St' else 'St ') + m[2])
        names = [x for x in names if key(x) not in seen and okay(x)]
        if not names or 'borough' in n.lower() or n.startswith('Greater '): continue
        seen |= {key(x) for x in names}
        t = next((i + 1 for i, k in enumerate(cut) if pop >= k), 5)
        if freq(n) >= 4.35 and pop >= 1e5: t = max(1, t - 1)
        small = pop < cut[-1] / 3
        (extra if small else tiers)[t].append('='.join(names))
    if cc == 'IN': extra[2].append('Goa')
    add('Geography', f'Name a city or town in {nm}', tiers, extra, noise='city')

# Countries, with the rarity they already have in the continent questions
rank = {}
for q in questions:
    if re.match(r'Name a country in ', q['prompt']):
        for t, line in enumerate(q['tiers']):
            for part in line.split(','):
                names = [n.strip() for n in part.split('=')]
                if key(names[0]) in map(key, ('Scotland', 'Wales', 'Holland')): continue
                rank[names[0]] = (min(t, rank.get(names[0], (9,))[0]), names)
for n, t in {'Australia': 0, 'New Zealand': 1, 'Fiji': 2, 'Papua New Guinea': 3, 'Samoa': 3, 'Tonga': 3, 'Solomon Islands': 4, 'Vanuatu': 4, 'Micronesia=Federated States of Micronesia': 5, 'Palau': 5, 'Marshall Islands': 5, 'Kiribati': 5, 'Tuvalu': 5, 'Nauru': 5}.items():
    names = n.split('='); rank[names[0]] = (t, names)
world = node("require('fs').writeFileSync('/dev/stdout',JSON.stringify(require('world-countries').map(c=>({n:c.name.common,l:c.landlocked,u:c.unMember,cur:Object.values(c.currencies||{}).map(x=>x.name)}))))", NM)
rk = {key(n): v for v in rank.values() for n in v[1]}
sovereign = {key(c['n']) for c in world if c['u']} | {key(x) for x in ('Kosovo', 'Vatican City', 'Taiwan', 'Palestine')}
missing = [c['n'] for c in world if c['u'] and key(c['n']) not in rk]; assert not missing, missing
def countries(prompt, test, pick=None, **o):
    t = [[] for _ in range(6)]
    for tier, names in sorted(rank.values(), key=lambda v: v[1][0]):
        names = pick(names) if pick else names
        if names and test(names): t[tier].append('='.join(names))
    # Close any gap so that every tier has an answer
    for i in range(6):
        if not t[i]:
            j = next((k for k in list(range(i + 1, 6)) + list(range(i - 1, -1, -1)) if len(t[k]) > 1), None)
            if j is not None: t[i].append(t[j].pop(0) if j > i else t[j].pop())
    add('Geography', prompt, t, closed=True, **o)
land = {key(c['n']) for c in world if c['l']} | {key('Vatican City')}
countries('Name a country with no coastline', lambda ns: any(key(n) in land for n in ns))
for letter in 'SMBCA':
    countries(f'Name a country that starts with the letter {letter}', lambda ns: True, lambda ns, l=letter: [n for n in ns if n[0] == l])

tiers = [['Dollar=US dollar=American dollar', 'Euro', 'Pound=Pound sterling=British pound=Sterling', 'Yen=Japanese yen'], ['Peso=Mexican peso', 'Rupee=Indian rupee', 'Yuan=Renminbi=RMB=Chinese yuan', 'Won=South Korean won', 'Franc=Swiss franc', 'Ruble=Rouble=Russian ruble', 'Canadian dollar', 'Australian dollar', 'Bitcoin'],
 ['Rand=South African rand', 'Real=Brazilian real', 'Lira=Turkish lira', 'Krona=Swedish krona=Krone', 'Dinar', 'Shekel=Israeli new shekel=New shekel', 'Baht=Thai baht', 'Zloty=Polish zloty', 'Riyal=Saudi riyal', 'Dirham=UAE dirham', 'Rial', 'Hong Kong dollar', 'New Zealand dollar'],
 ['Shilling=Kenyan shilling', 'Dong=Vietnamese dong', 'Rupiah=Indonesian rupiah', 'Ringgit=Malaysian ringgit', 'Forint=Hungarian forint', 'Koruna=Czech koruna', 'Naira=Nigerian naira', 'Sol=Peruvian sol', 'Taka=Bangladeshi taka', 'Deutsche mark=German mark=Mark', 'Drachma', 'Guilder', 'Peseta', 'Escudo'],
 ['Hryvnia=Ukrainian hryvnia', 'Lev=Bulgarian lev', 'Leu=Romanian leu', 'Lek=Albanian lek', 'Birr=Ethiopian birr', 'Cedi=Ghanaian cedi', 'Kyat', 'Kip', 'Riel', 'Dram', 'Lari', 'Bolivar', 'Boliviano', 'Quetzal', 'Lempira', 'Colon', 'Kuna', 'Balboa', 'Tenge', 'Som', 'Tugrik', 'Afghani', 'Kwacha', 'Pula', 'Krona islandic=Icelandic krona', 'Guarani', 'Gourde', 'Manat', 'CFA franc'],
 ['Dalasi', 'Metical', 'Kwanza', 'Nakfa', 'Ouguiya', 'Ariary', 'Loti', 'Lilangeni', 'Leone', 'Paanga', 'Vatu', 'Tala', 'Kina', 'Ngultrum', 'Rufiyaa', 'Pataca', 'Somoni', 'Denar', 'Convertible mark', 'Dobra', 'Cordoba']]
have = {key(n) for t in tiers for p in t for n in p.split('=')}; extra = [[] for _ in range(6)]
for t, line in ALSO['Name a currency, past or present'].items():
    for p in line.split(','):
        n = [x for x in p.split('=') if key(x) not in have]
        if n: have |= {key(x) for x in n}; extra[t].append('='.join(n))
for grp in [[x] for c in world for x in c['cur']] + W('monetary_unit.n.01'):
    n = [x for x in map(clean, grp) if okay(x) and key(x) not in have and 'monetary unit' not in x]
    if n: have |= {key(x) for x in n}; extra[3 if ' ' in n[0] else 4].append('='.join(dict.fromkeys(n)))
add('Geography', 'Name a currency, past or present', tiers, extra)

mons = [p for p in node("require('fs').writeFileSync('/dev/stdout',JSON.stringify(require('pokemon').all()))", NM)]
top = 'Pikachu,Charizard,Mewtwo,Eevee,Bulbasaur,Squirtle,Charmander'.split(',')
second = 'Snorlax,Jigglypuff,Gengar,Mew,Lucario,Meowth,Magikarp,Greninja,Psyduck,Gyarados,Blastoise,Venusaur,Ditto,Rayquaza,Raichu,Dragonite,Lugia,Arceus,Piplup,Sylveon,Umbreon,Garchomp'.split(',')
gen = lambda i: next(k for k, m in enumerate([151, 251, 386, 493, 649, 721, 809, 905, 2000]) if i <= m)
t = [top, second, [], [], [], []]
for i, p in enumerate(mons, 1):
    if p in top or p in second: continue
    t[2 if i <= 151 else 3 if gen(i) in (1, 2, 3) else 4 if gen(i) in (4, 5) or gen(i) == 6 else 5].append(clean(p.replace('♀', ' F').replace('♂', ' M')))
t[2] = [x for x in t[2] if not x.startswith('Nidoran')] + ['Nidoran']
add('Games', 'Name a Pokemon', t)

words = [w for w in node("require('fs').writeFileSync('/dev/stdout',JSON.stringify(require('an-array-of-english-words')))", NM) if not BAD.search(w)]
names = {l.lower() for s in wn.all_synsets() for l in s.lemma_names() if l.isalpha() and l.islower()}
def wordq(prompt, test, more=()):
    ws = sorted({w for w in list(words) + [n for n in names if 2 < len(n)] + list(more) if test(w)}, key=lambda w: (-freq(w), w))
    shown = [w for w in ws if freq(w) >= 1.0 and w in names or w in more]; rest = [w for w in ws if w not in set(shown)]
    n = len(shown); cuts = [max(3, n * 4 // 100), n * 14 // 100 + 2, n * 32 // 100 + 2, n * 55 // 100 + 2, n * 78 // 100 + 2, n]
    t, a = [], 0
    for c in cuts: t.append(shown[a:c]); a = max(a, c)
    assert all(t), (prompt, n)
    add('Words', prompt, t, [[], [], [], [], [w for w in rest if freq(w) >= 1.6], [w for w in rest if freq(w) < 1.6]], exact=True)
wordq('Name a word that ends in “ology”', lambda w: w.endswith('ology') and len(w) > 5, ['scientology', 'astrology', 'mixology', 'ufology', 'reflexology', 'biotechnology', 'nanotechnology'])
wordq('Name a word that ends in “ship”', lambda w: w.endswith('ship') and len(w) > 4)
wordq('Name a word with “fish” in it', lambda w: 'fish' in w and w != 'fish')
wordq('Name a five-letter word that starts with K', lambda w: len(w) == 5 and w[0] == 'k')
wordq('Name a word that starts with “under”', lambda w: w.startswith('under') and w != 'under')
wordq('Name a word that reads the same backwards', lambda w: len(w) > 2 and w == w[::-1] and w not in ('iii', 'xxx', 'ccc', 'mmm', 'xix', 'xcx', 'tit', 'boob', 'ana', 'aba', 'tat'), ['racecar', 'tacocat', 'hannah', 'rotator', 'otto', 'aibohphobia'])
wordq('Name a word that ends in “phobia”', lambda w: w.endswith('phobia') and w != 'phobia', ['arachnophobia', 'claustrophobia', 'homophobia', 'xenophobia', 'agoraphobia', 'hydrophobia', 'coulrophobia', 'trypophobia', 'nyctophobia', 'aerophobia', 'thalassophobia', 'megalophobia', 'triskaidekaphobia', 'hippopotomonstrosesquippedaliophobia', 'nomophobia', 'ophidiophobia', 'trypanophobia', 'glossophobia', 'islamophobia', 'transphobia', 'arachibutyrophobia', 'mysophobia', 'emetophobia', 'cynophobia', 'pyrophobia', 'necrophobia', 'pteromerhanophobia', 'atychiphobia', 'entomophobia', 'autophobia'])

# Surface is only for the one or two answers nearly everyone thinks of first. Everything else moves up,
# and the less common part of the next two tiers moves up with it.
moves = {}
def climb(q, order):
    names = [[p.split('=')[0].strip() for p in line.split(',')] for line in q['tiers']]
    out = []
    for i, keep in ((0, lambda n: 2 if n > 2 else 1), (1, lambda n: -(-n * 55 // 100)), (2, lambda n: -(-n * 60 // 100))):
        ns = sorted(names[i], key=order) if order else names[i]
        out.append(ns[keep(len(ns)):])
    moves[q['prompt']] = out
alias = {}
for q in questions:
    alias = {p.split('=')[0].strip(): max(freq(n.strip()) for n in p.split('=')) for line in q['tiers'] for p in line.split(',')}
    climb(q, lambda n: -alias[n])
for q in full: climb(q, None)

js = '/* Generated by tools/build_bank.py. Do not edit by hand.\n * WordNet 3.0 Copyright 2006 by Princeton University. City names from GeoNames (CC BY 4.0). */\n(function (root) {\n  const B = typeof module !== \'undefined\' ? require(\'./questions.js\') : root.KRILL_QUESTIONS;\n  const more = ' + json.dumps(out, ensure_ascii=False, indent=0) + ';\n  B.forEach(q => { if (more[q.prompt]) q.extra = more[q.prompt]; });\n  const full = ' + json.dumps(full, ensure_ascii=False, indent=0) + ';\n  full.forEach(q => B.push({ ...q, built: true }));\n  // Answers that climb a tier: from Surface, from Shallows, from Reef.\n  const climb = ' + json.dumps(moves, ensure_ascii=False, indent=0) + ';\n  const first = p => p.split(\'=\')[0].trim();\n  B.forEach(q => {\n    const t = q.tiers.map(l => l.split(\',\')), up = (climb[q.prompt] || []).map(l => new Set(l)), went = up.map((s, i) => t[i].filter(p => s.has(first(p))));\n    up.forEach((s, i) => { t[i] = t[i].filter(p => !s.has(first(p))); }); went.forEach((l, i) => { t[i + 1] = l.concat(t[i + 1]); });\n    q.tiers = t.map(l => l.join(\',\'));\n  });\n  if (typeof module !== \'undefined\') module.exports = B;\n})(typeof window !== \'undefined\' ? window : globalThis);\n'
open(ROOT + '/js/bank.js', 'w').write(js)
print(len(questions) + len(full), 'questions;', sum(len([x for t in v for x in t.split(',') if x]) for v in out.values()), 'extra answers;', len(js) // 1024, 'KB')
for f in full: print(f['prompt'], [t[:60] for t in f['tiers']])
