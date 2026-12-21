/*!
 * SpiceHaven — starter menu & shop settings.
 * Everything here is editable from the Admin dashboard (Menu + Settings tabs).
 * Prices, hours, delivery zones and promo codes are STARTER VALUES for the owner to confirm.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHSeed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ALLERGENS = [
    { id: 'celery', name: 'Celery' }, { id: 'gluten', name: 'Cereals containing gluten' },
    { id: 'crustaceans', name: 'Crustaceans' }, { id: 'eggs', name: 'Eggs' }, { id: 'fish', name: 'Fish' },
    { id: 'lupin', name: 'Lupin' }, { id: 'milk', name: 'Milk' }, { id: 'molluscs', name: 'Molluscs' },
    { id: 'mustard', name: 'Mustard' }, { id: 'nuts', name: 'Tree nuts' }, { id: 'peanuts', name: 'Peanuts' },
    { id: 'sesame', name: 'Sesame' }, { id: 'soya', name: 'Soya' }, { id: 'sulphites', name: 'Sulphur dioxide / sulphites' }
  ];

  // ---------- reusable option groups ----------
  function sauce(id) {
    return { id: id || 'sauce', name: 'Flavour', type: 'single', required: true, choices: [
      { id: 'lemon', name: 'Lemon & Herb', price: 0 }, { id: 'mango', name: 'Mango & Lime', price: 0 },
      { id: 'medium', name: 'Medium Peri', price: 0 }, { id: 'hot', name: 'Hot Peri', price: 0 },
      { id: 'fire', name: 'Haven Fire (extra hot)', price: 0 }, { id: 'bbq', name: 'Smoky BBQ', price: 0 },
      { id: 'honey', name: 'Honey Chilli', price: 0 }, { id: 'buffalo', name: 'Buffalo', price: 0 },
      { id: 'garlic', name: 'Garlic Parmesan', price: 0.50 }, { id: 'plain', name: 'Plain / no sauce', price: 0 }
    ] };
  }
  function meal() {
    return { id: 'meal', name: 'Make it a meal?', type: 'single', required: true, choices: [
      { id: 'no', name: 'No thanks', price: 0 },
      { id: 'meal', name: 'Meal: regular fries + can', price: 2.50 },
      { id: 'large', name: 'Large meal: large fries + can', price: 3.50 }
    ] };
  }
  function drink(id, label) {
    return { id: id || 'drink', name: label || 'Choose your drink', type: 'single', required: true, choices: [
      { id: 'coke', name: 'Coca-Cola', price: 0 }, { id: 'zero', name: 'Coke Zero', price: 0 },
      { id: 'pepsimax', name: 'Pepsi Max', price: 0 }, { id: 'fanta', name: 'Fanta Orange', price: 0 },
      { id: 'sprite', name: 'Sprite', price: 0 }, { id: 'rubicon', name: 'Rubicon Mango', price: 0 },
      { id: 'water', name: 'Still water', price: 0 }
    ] };
  }
  function extras() {
    return { id: 'extras', name: 'Extras', type: 'multi', required: false, max: 6, choices: [
      { id: 'cheese', name: 'Extra cheese', price: 0.80 }, { id: 'jalapeno', name: 'Jalapeños', price: 0.60 },
      { id: 'turkey', name: 'Turkey rasher', price: 1.00 }, { id: 'hashbrown', name: 'Hash brown', price: 0.90 },
      { id: 'onionrings', name: 'Onion rings (2)', price: 0.90 }, { id: 'egg', name: 'Fried egg', price: 0.80 }
    ] };
  }
  function dips() {
    return { id: 'dips', name: 'Add a dip', type: 'multi', required: false, max: 4, choices: [
      { id: 'garlicmayo', name: 'Garlic mayo', price: 0.60 }, { id: 'chillimayo', name: 'Chilli mayo', price: 0.60 },
      { id: 'bbqdip', name: 'BBQ', price: 0.60 }, { id: 'mintraita', name: 'Mint raita', price: 0.70 },
      { id: 'cheesedip', name: 'Cheese sauce', price: 0.80 }, { id: 'sriracha', name: 'Sriracha', price: 0.60 }
    ] };
  }
  function pizzaSize(p10, p12, p14) {
    return { id: 'size', name: 'Size', type: 'single', required: true, replacesPrice: true, choices: [
      { id: '10', name: '10″ Medium', price: p10 }, { id: '12', name: '12″ Large', price: p12 }, { id: '14', name: '14″ Family', price: p14 }
    ] };
  }
  function crust() {
    return { id: 'crust', name: 'Base', type: 'single', required: true, choices: [
      { id: 'classic', name: 'Classic hand-stretched', price: 0 }, { id: 'thin', name: 'Thin & crispy', price: 0 },
      { id: 'stuffed', name: 'Cheese-stuffed crust', price: 1.50 }
    ] };
  }
  function toppings() {
    return { id: 'toppings', name: 'Extra toppings', type: 'multi', required: false, max: 8, choices: [
      { id: 'mozz', name: 'Mozzarella', price: 1.00 }, { id: 'chicken', name: 'Tikka chicken', price: 1.20 },
      { id: 'lamb', name: 'Spiced lamb', price: 1.20 }, { id: 'pepperoni', name: 'Beef pepperoni', price: 1.20 },
      { id: 'mushroom', name: 'Mushrooms', price: 0.80 }, { id: 'peppers', name: 'Peppers', price: 0.80 },
      { id: 'onion', name: 'Red onion', price: 0.80 }, { id: 'olives', name: 'Black olives', price: 0.80 },
      { id: 'jalap', name: 'Jalapeños', price: 0.80 }, { id: 'sweetcorn', name: 'Sweetcorn', price: 0.80 }
    ] };
  }
  function wingQty(base) {
    return { id: 'qty', name: 'How many?', type: 'single', required: true, replacesPrice: true, choices: [
      { id: '6', name: '6 pieces', price: base }, { id: '10', name: '10 pieces', price: +(base * 1.55).toFixed(2) },
      { id: '20', name: '20 pieces (sharing)', price: +(base * 2.85).toFixed(2) }
    ] };
  }
  function spiceLevel() {
    return { id: 'heat', name: 'Spice level', type: 'single', required: true, choices: [
      { id: 'mild', name: 'Mild', price: 0 }, { id: 'medium', name: 'Medium', price: 0 }, { id: 'hot', name: 'Hot', price: 0 }, { id: 'desi', name: 'Desi hot 🔥', price: 0 }
    ] };
  }

  var categories = [
    { id: 'deals', name: 'Meal Deals', blurb: 'Big flavour, better value. Perfect for sharing.' },
    { id: 'wings', name: 'Wings', blurb: 'Marinated for 24 hours, flame-finished, tossed in your sauce.' },
    { id: 'pizza', name: 'Stone-baked Pizza', blurb: '48-hour dough, hand-stretched, baked hot and fast.' },
    { id: 'burgers', name: 'Burgers', blurb: 'Smashed beef and crispy chicken in toasted brioche.' },
    { id: 'wraps', name: 'Wraps', blurb: 'Grilled tortilla, loaded and sealed on the plancha.' },
    { id: 'grill', name: 'Spice Grill', blurb: 'Tandoor-style classics from our charcoal grill.' },
    { id: 'sides', name: 'Sides', blurb: 'The supporting cast that steals the show.' },
    { id: 'kids', name: 'Kids', blurb: 'Smaller portions, same quality. Includes a drink.' },
    { id: 'desserts', name: 'Desserts & Shakes', blurb: 'Save room. Seriously.' },
    { id: 'drinks', name: 'Drinks', blurb: 'Ice-cold cans, bottles and lassi.' }
  ];

  var items = [
    // ---------- deals ----------
    { id: 'deal-solo', cat: 'deals', name: 'Solo Feast', price: 11.99, art: 'deal', tags: ['popular'], spice: 1,
      desc: '6 wings, 3 crispy strips, regular fries and a can. Pick one flavour for the lot.',
      allergens: ['gluten', 'eggs', 'milk', 'mustard'], options: [sauce(), drink()] },
    { id: 'deal-duo', cat: 'deals', name: 'Date Night Duo', price: 22.99, art: 'pizza', hue: 'pepperoni', tags: ['popular'],
      desc: 'Any 12″ pizza, 6 wings, garlic bread and two cans.',
      allergens: ['gluten', 'milk', 'eggs'], options: [
        { id: 'pizza', name: 'Choose your pizza', type: 'single', required: true, choices: [
          { id: 'margherita', name: 'Margherita', price: 0 }, { id: 'tikka', name: 'Chicken Tikka Masala Pizza', price: 0 },
          { id: 'pepperoni', name: 'Pepperoni Inferno', price: 0 }, { id: 'veggie', name: 'Garden Veg', price: 0 }, { id: 'bbq', name: 'BBQ Chicken', price: 0 } ] },
        sauce('sauce'), drink('drink1', 'Drink 1'), drink('drink2', 'Drink 2') ] },
    { id: 'deal-family', cat: 'deals', name: 'Family Bucket', price: 34.99, art: 'bucket', tags: ['popular', 'sharing'], spice: 1,
      desc: 'Two 12″ pizzas, 12 wings, 2 large fries, garlic bread and a 1.5L bottle. Feeds 4.',
      allergens: ['gluten', 'milk', 'eggs', 'mustard'], options: [
        { id: 'pizza1', name: 'Pizza 1', type: 'single', required: true, choices: [
          { id: 'margherita', name: 'Margherita', price: 0 }, { id: 'tikka', name: 'Chicken Tikka Masala Pizza', price: 0 }, { id: 'pepperoni', name: 'Pepperoni Inferno', price: 0 }, { id: 'veggie', name: 'Garden Veg', price: 0 } ] },
        { id: 'pizza2', name: 'Pizza 2', type: 'single', required: true, choices: [
          { id: 'margherita', name: 'Margherita', price: 0 }, { id: 'tikka', name: 'Chicken Tikka Masala Pizza', price: 0 }, { id: 'pepperoni', name: 'Pepperoni Inferno', price: 0 }, { id: 'veggie', name: 'Garden Veg', price: 0 } ] },
        sauce(),
        { id: 'bottle', name: '1.5L bottle', type: 'single', required: true, choices: [ { id: 'coke', name: 'Coca-Cola', price: 0 }, { id: 'zero', name: 'Coke Zero', price: 0 }, { id: 'fanta', name: 'Fanta', price: 0 } ] } ] },
    { id: 'deal-lunch', cat: 'deals', name: 'Lunch Box', price: 7.49, art: 'box', tags: ['value'],
      desc: 'Any wrap or chicken burger with fries and a can. Served 12:00–16:00 every day.',
      allergens: ['gluten', 'eggs', 'milk'], options: [
        { id: 'main', name: 'Choose your main', type: 'single', required: true, choices: [ { id: 'wrap', name: 'Peri Chicken Wrap', price: 0 }, { id: 'burger', name: 'Crispy Chicken Burger', price: 0 }, { id: 'paneer', name: 'Paneer Tikka Wrap', price: 0 } ] },
        drink() ] },

    // ---------- wings ----------
    { id: 'wings-peri', cat: 'wings', name: 'Flame-grilled Peri Wings', price: 5.99, art: 'wings', tags: ['popular', 'halal'], spice: 2,
      desc: 'Bone-in wings, peri-peri marinated overnight and charred on the grill.',
      allergens: ['mustard'], options: [wingQty(5.99), sauce(), dips()] },
    { id: 'wings-crispy', cat: 'wings', name: 'Crispy Buttermilk Wings', price: 6.29, art: 'wings2', tags: ['halal'], spice: 1,
      desc: 'Buttermilk-brined, double-dredged and fried until shatteringly crisp.',
      allergens: ['gluten', 'milk', 'eggs'], options: [wingQty(6.29), sauce(), dips()] },
    { id: 'wings-boneless', cat: 'wings', name: 'Boneless Bites', price: 6.49, art: 'bites', tags: ['halal', 'new'], spice: 1,
      desc: 'Chunks of thigh meat in our spiced crumb. All of the flavour, none of the bones.',
      allergens: ['gluten', 'eggs', 'milk'], options: [wingQty(6.49), sauce(), dips()] },
    { id: 'wings-tandoori', cat: 'wings', name: 'Tandoori Wings', price: 6.49, art: 'wings3', tags: ['halal', 'signature'], spice: 2,
      desc: 'Yoghurt, kashmiri chilli and garam masala marinade, finished in the tandoor.',
      allergens: ['milk', 'mustard'], options: [wingQty(6.49), dips()] },

    // ---------- pizza ----------
    { id: 'pizza-margherita', cat: 'pizza', name: 'Margherita', price: 8.99, art: 'pizza', hue: 'margherita', tags: ['veg'],
      desc: 'San Marzano tomato, fior di latte mozzarella, basil and olive oil.',
      allergens: ['gluten', 'milk'], options: [pizzaSize(8.99, 10.99, 13.49), crust(), toppings()] },
    { id: 'pizza-tikka', cat: 'pizza', name: 'Chicken Tikka Masala Pizza', price: 10.99, art: 'pizza', hue: 'tikka', tags: ['signature', 'halal'], spice: 2,
      desc: 'Our house masala sauce, tikka chicken, red onion, green chilli and fresh coriander.',
      allergens: ['gluten', 'milk', 'nuts'], options: [pizzaSize(10.99, 12.99, 15.49), crust(), toppings()] },
    { id: 'pizza-pepperoni', cat: 'pizza', name: 'Pepperoni Inferno', price: 10.49, art: 'pizza', hue: 'pepperoni', tags: ['popular', 'halal'], spice: 3,
      desc: 'Double beef pepperoni, hot honey drizzle and pickled jalapeños.',
      allergens: ['gluten', 'milk'], options: [pizzaSize(10.49, 12.49, 14.99), crust(), toppings()] },
    { id: 'pizza-bbq', cat: 'pizza', name: 'BBQ Chicken', price: 10.49, art: 'pizza', hue: 'bbq', tags: ['halal'],
      desc: 'Smoky BBQ base, grilled chicken, sweetcorn, red onion and mozzarella.',
      allergens: ['gluten', 'milk', 'mustard', 'sulphites'], options: [pizzaSize(10.49, 12.49, 14.99), crust(), toppings()] },
    { id: 'pizza-veg', cat: 'pizza', name: 'Garden Veg', price: 9.49, art: 'pizza', hue: 'veg', tags: ['veg'],
      desc: 'Mushrooms, peppers, olives, red onion, sweetcorn and cherry tomatoes.',
      allergens: ['gluten', 'milk'], options: [pizzaSize(9.49, 11.49, 13.99), crust(), toppings()] },
    { id: 'pizza-lamb', cat: 'pizza', name: 'Keema Lamb', price: 11.49, art: 'pizza', hue: 'keema', tags: ['halal', 'new'], spice: 2,
      desc: 'Spiced lamb keema, peas, red onion, mozzarella and a mint yoghurt swirl.',
      allergens: ['gluten', 'milk'], options: [pizzaSize(11.49, 13.49, 15.99), crust(), toppings()] },

    // ---------- burgers ----------
    { id: 'burger-smash', cat: 'burgers', name: 'Double Smash', price: 8.99, art: 'burger', tags: ['popular', 'halal'],
      desc: 'Two smashed 3oz beef patties, American cheese, pickles, onions and Haven sauce.',
      allergens: ['gluten', 'milk', 'eggs', 'mustard', 'sesame'], options: [meal(), extras()] },
    { id: 'burger-crispy', cat: 'burgers', name: 'Crispy Chicken Burger', price: 7.49, art: 'burger2', tags: ['halal'],
      desc: 'Buttermilk fillet, shredded lettuce, pickles and garlic mayo on brioche.',
      allergens: ['gluten', 'milk', 'eggs', 'sesame'], options: [sauce(), meal(), extras()] },
    { id: 'burger-fire', cat: 'burgers', name: 'Haven Fire Burger', price: 8.49, art: 'burger3', tags: ['signature', 'halal'], spice: 3,
      desc: 'Crispy fillet dunked in Haven Fire, jalapeños, pepper jack and cooling slaw.',
      allergens: ['gluten', 'milk', 'eggs', 'mustard', 'sesame'], options: [meal(), extras()] },
    { id: 'burger-paneer', cat: 'burgers', name: 'Paneer Tikka Burger', price: 7.99, art: 'burger2', tags: ['veg'], spice: 1,
      desc: 'Charred paneer steak, mint chutney, pickled onion and tamarind mayo.',
      allergens: ['gluten', 'milk', 'eggs', 'sesame', 'mustard'], options: [meal(), extras()] },

    // ---------- wraps ----------
    { id: 'wrap-peri', cat: 'wraps', name: 'Peri Chicken Wrap', price: 6.99, art: 'wrap', tags: ['popular', 'halal'], spice: 1,
      desc: 'Grilled peri chicken, lettuce, tomato, cheese and garlic mayo.',
      allergens: ['gluten', 'milk', 'eggs'], options: [sauce(), meal()] },
    { id: 'wrap-doner', cat: 'wraps', name: 'Lamb Doner Wrap', price: 7.49, art: 'wrap', tags: ['halal'],
      desc: 'Shaved lamb doner, salad, chilli sauce and garlic yoghurt.',
      allergens: ['gluten', 'milk', 'soya'], options: [meal()] },
    { id: 'wrap-paneer', cat: 'wraps', name: 'Paneer Tikka Wrap', price: 6.79, art: 'wrap', tags: ['veg'], spice: 1,
      desc: 'Tandoori paneer, peppers, onions, mint chutney and crunchy salad.',
      allergens: ['gluten', 'milk'], options: [meal()] },

    // ---------- grill ----------
    { id: 'grill-tikka', cat: 'grill', name: 'Chicken Tikka (6 pcs)', price: 7.99, art: 'skewer', tags: ['halal', 'signature'], spice: 2,
      desc: 'Chicken breast marinated in yoghurt and spices, charcoal grilled. Served with salad and mint raita.',
      allergens: ['milk', 'mustard'], options: [spiceLevel(), { id: 'bread', name: 'Add a bread', type: 'single', required: false, choices: [ { id: 'naan', name: 'Plain naan', price: 1.80 }, { id: 'garlicnaan', name: 'Garlic naan', price: 2.20 }, { id: 'rice', name: 'Pilau rice', price: 2.50 } ] }] },
    { id: 'grill-seekh', cat: 'grill', name: 'Lamb Seekh Kebab (3 pcs)', price: 8.49, art: 'skewer2', tags: ['halal'], spice: 2,
      desc: 'Minced lamb with ginger, green chilli and coriander, grilled on the skewer.',
      allergens: ['milk'], options: [spiceLevel(), { id: 'bread', name: 'Add a bread', type: 'single', required: false, choices: [ { id: 'naan', name: 'Plain naan', price: 1.80 }, { id: 'garlicnaan', name: 'Garlic naan', price: 2.20 }, { id: 'rice', name: 'Pilau rice', price: 2.50 } ] }] },
    { id: 'grill-mixed', cat: 'grill', name: 'Mixed Grill Platter', price: 16.99, art: 'platter', tags: ['sharing', 'halal'], spice: 2,
      desc: 'Tikka, seekh kebab, lamb chops and tandoori wings on a bed of onions. Serves 2.',
      allergens: ['milk', 'mustard'], options: [spiceLevel()] },
    { id: 'grill-chops', cat: 'grill', name: 'Lamb Chops (4 pcs)', price: 12.99, art: 'skewer2', tags: ['halal', 'new'], spice: 2,
      desc: 'Marinated for 24 hours in papaya and spices, grilled pink.',
      allergens: ['milk'], options: [spiceLevel()] },

    // ---------- sides ----------
    { id: 'side-fries', cat: 'sides', name: 'Skin-on Fries', price: 2.79, art: 'fries', tags: ['veg'],
      desc: 'Crispy, fluffy and salted just right.', allergens: [], options: [
        { id: 'size', name: 'Size', type: 'single', required: true, replacesPrice: true, choices: [ { id: 'reg', name: 'Regular', price: 2.79 }, { id: 'large', name: 'Large', price: 3.49 } ] },
        { id: 'season', name: 'Seasoning', type: 'single', required: true, choices: [ { id: 'salt', name: 'Sea salt', price: 0 }, { id: 'peri', name: 'Peri salt', price: 0 }, { id: 'masala', name: 'Masala (chaat)', price: 0.30 } ] } ] },
    { id: 'side-loaded', cat: 'sides', name: 'Loaded Masala Fries', price: 4.99, art: 'fries2', tags: ['signature', 'veg'], spice: 1,
      desc: 'Fries, cheese sauce, chilli, onion, coriander, tamarind and yoghurt drizzle.', allergens: ['milk'], options: [] },
    { id: 'side-garlic', cat: 'sides', name: 'Cheesy Garlic Bread', price: 3.99, art: 'bread', tags: ['veg'],
      desc: 'Stone-baked with garlic butter and mozzarella.', allergens: ['gluten', 'milk'], options: [] },
    { id: 'side-rings', cat: 'sides', name: 'Onion Rings (8)', price: 2.99, art: 'rings', tags: ['veg'],
      desc: 'Beer-free batter, served with BBQ dip.', allergens: ['gluten'], options: [] },
    { id: 'side-samosa', cat: 'sides', name: 'Vegetable Samosas (3)', price: 3.49, art: 'samosa', tags: ['veg'], spice: 1,
      desc: 'Crisp pastry filled with spiced potato and peas. With tamarind chutney.', allergens: ['gluten'], options: [] },
    { id: 'side-slaw', cat: 'sides', name: 'Creamy Slaw', price: 1.79, art: 'slaw', tags: ['veg'],
      desc: 'Fresh cabbage and carrot in a light dressing.', allergens: ['eggs', 'mustard'], options: [] },

    // ---------- kids ----------
    { id: 'kids-nuggets', cat: 'kids', name: 'Kids Nuggets', price: 4.99, art: 'bites', tags: ['halal'],
      desc: '5 chicken nuggets, small fries and a Capri-Sun.', allergens: ['gluten', 'eggs'], options: [] },
    { id: 'kids-burger', cat: 'kids', name: 'Kids Cheeseburger', price: 4.99, art: 'burger', tags: ['halal'],
      desc: 'Single beef patty with cheese, small fries and a Capri-Sun.', allergens: ['gluten', 'milk', 'sesame'], options: [] },
    { id: 'kids-pizza', cat: 'kids', name: 'Kids 7″ Pizza', price: 4.99, art: 'pizza', hue: 'margherita', tags: ['veg'],
      desc: 'Cheese and tomato or add one topping free. With a Capri-Sun.', allergens: ['gluten', 'milk'], options: [
        { id: 'topping', name: 'Free topping', type: 'single', required: false, choices: [ { id: 'chicken', name: 'Chicken', price: 0 }, { id: 'sweetcorn', name: 'Sweetcorn', price: 0 }, { id: 'pepperoni', name: 'Pepperoni', price: 0 } ] } ] },

    // ---------- desserts ----------
    { id: 'des-cookie', cat: 'desserts', name: 'Warm Cookie Dough', price: 4.49, art: 'cookie', tags: ['popular', 'veg'],
      desc: 'Gooey cookie dough baked to order, topped with vanilla ice cream.', allergens: ['gluten', 'milk', 'eggs', 'soya'], options: [] },
    { id: 'des-gulab', cat: 'desserts', name: 'Gulab Jamun (3)', price: 3.49, art: 'gulab', tags: ['veg'],
      desc: 'Warm milk dumplings in rose and cardamom syrup.', allergens: ['milk', 'gluten', 'nuts'], options: [] },
    { id: 'des-cake', cat: 'desserts', name: 'Chocolate Fudge Cake', price: 3.99, art: 'cake', tags: ['veg'],
      desc: 'Rich, dense and served warm.', allergens: ['gluten', 'milk', 'eggs', 'soya'], options: [] },
    { id: 'des-shake', cat: 'desserts', name: 'Thick Shake', price: 4.29, art: 'shake', tags: ['veg'],
      desc: 'Made with real ice cream.', allergens: ['milk'], options: [
        { id: 'flavour', name: 'Flavour', type: 'single', required: true, choices: [ { id: 'oreo', name: 'Oreo', price: 0 }, { id: 'lotus', name: 'Lotus Biscoff', price: 0.30 }, { id: 'strawberry', name: 'Strawberry', price: 0 }, { id: 'mango', name: 'Mango', price: 0 }, { id: 'ferrero', name: 'Ferrero', price: 0.50 } ] } ] },

    // ---------- drinks ----------
    { id: 'drink-can', cat: 'drinks', name: 'Can (330ml)', price: 1.30, art: 'can', tags: [],
      desc: 'Your favourite soft drink, served ice-cold from the fridge.', allergens: [], options: [drink('drink', 'Choose a can')] },
    { id: 'drink-bottle', cat: 'drinks', name: '1.5L Bottle', price: 3.29, art: 'bottle', tags: [],
      desc: 'A big 1.5 litre bottle, perfect for sharing with the family.', allergens: [], options: [
        { id: 'drink', name: 'Choose a bottle', type: 'single', required: true, choices: [ { id: 'coke', name: 'Coca-Cola', price: 0 }, { id: 'zero', name: 'Coke Zero', price: 0 }, { id: 'fanta', name: 'Fanta Orange', price: 0 }, { id: 'sprite', name: 'Sprite', price: 0 } ] } ] },
    { id: 'drink-lassi', cat: 'drinks', name: 'Mango Lassi', price: 3.49, art: 'lassi', tags: ['veg', 'signature'],
      desc: 'Alphonso mango blended with yoghurt and a pinch of cardamom.', allergens: ['milk'], options: [] },
    { id: 'drink-water', cat: 'drinks', name: 'Still Water (500ml)', price: 1.10, art: 'water', tags: [],
      desc: 'Chilled still spring water in a 500ml bottle.', allergens: [], options: [] }
  ];

  var settings = {
    name: 'SpiceHaven',
    tagline: 'Wings, pizza & spice-grill. Made fresh in Northampton.',
    phone: '+44 7492 600348',
    email: 'awaisnad2@gmail.com',
    owner: 'Hafiz Awais Nadeem',
    addressLine: '',           // street address: add in Admin > Settings once confirmed
    city: 'Northampton',
    postcode: '',
    country: 'United Kingdom',
    currency: 'GBP',
    timezone: 'Europe/London',
    halal: true,
    ordersPaused: false,
    pauseMessage: 'We are taking a short break from online orders. Please call us to order.',
    collectionMins: 20,
    deliveryMins: 45,
    collectionMinOrder: 0,
    serviceFee: 0,             // must stay 0: compulsory fees belong in menu prices (DMCC Act 2024)
    legalName: '', companyNumber: '', vatNumber: '', fhrsRating: '', fhrsUrl: '',
    acceptCash: true,
    acceptCard: true,          // card requires STRIPE_SECRET_KEY on the server; hidden automatically if not configured
    hours: {
      mon: [{ open: '12:00', close: '23:00' }], tue: [{ open: '12:00', close: '23:00' }],
      wed: [{ open: '12:00', close: '23:00' }], thu: [{ open: '12:00', close: '23:00' }],
      fri: [{ open: '12:00', close: '23:00' }], sat: [{ open: '12:00', close: '23:00' }],
      sun: [{ open: '13:00', close: '23:00' }]
    },
    zones: [
      { id: 'z1', name: 'Zone 1 — Town centre & Semilong', districts: ['NN1', 'NN2'], fee: 1.99, minOrder: 12, freeOver: 30, active: true },
      { id: 'z2', name: 'Zone 2 — North & West', districts: ['NN3', 'NN5'], fee: 2.99, minOrder: 15, freeOver: 40, active: true },
      { id: 'z3', name: 'Zone 3 — South & outer', districts: ['NN4', 'NN7'], fee: 3.99, minOrder: 20, freeOver: 50, active: true }
    ],
    autoOffer: { active: true, percent: 10, minSubtotal: 25, label: '10% off online orders over £25' },
    promos: [
      { code: 'WELCOME10', type: 'percent', value: 15, minSubtotal: 15, firstOrderOnly: true, active: true, label: '15% off your first order' },
      { code: 'HAVEN5', type: 'fixed', value: 5, minSubtotal: 35, active: true, label: '£5 off orders over £35' },
      { code: 'COLLECT20', type: 'percent', value: 20, minSubtotal: 20, mode: 'collection', active: true, label: '20% off collection over £20' }
    ],
    announcement: 'Free delivery on orders over £30 in NN1 & NN2 • Use WELCOME10 for 15% off your first order',
    social: { instagram: '', facebook: '', tiktok: '' }
  };

  return { ALLERGENS: ALLERGENS, menu: { categories: categories, items: items }, settings: settings };
});
