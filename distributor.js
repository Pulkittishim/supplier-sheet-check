/* Dealer worksheet calculations. Inputs are decimal strings. Round only for display. */
(function () {
  "use strict";
  const hundred = [100n, 1n];
  const rational = n => [n, 1n];
  const add = (a, b) => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
  const sub = (a, b) => [a[0] * b[1] - b[0] * a[1], a[1] * b[1]];
  const mul = (a, b) => [a[0] * b[0], a[1] * b[1]];
  const div = (a, b) => [a[0] * b[1], a[1] * b[0]];
  const floor = a => a[0] / a[1];
  const ceil = a => (a[0] + a[1] - 1n) / a[1];
  function read(value, name, allowZero = false) {
    const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(String(value ?? "").trim());
    if (!match) throw Error("Enter " + name + " as a nonnegative number with up to six decimal places.");
    const fraction = match[2] || "";
    const numerator = BigInt(match[1] + fraction);
    if (!allowZero && numerator === 0n) throw Error("Enter " + name + " greater than zero.");
    return [numerator, 10n ** BigInt(fraction.length)];
  }
  function count(value, name) {
    if (!/^[1-9]\d{0,8}$/.test(String(value ?? "").trim())) throw Error("Enter a positive whole number for " + name + ".");
    return BigInt(String(value).trim());
  }
  function fixed(a, digits = 2) {
    const abs = a[0] < 0n ? -a[0] : a[0];
    const n = (2n * abs * 10n ** BigInt(digits) + a[1]) / (2n * a[1]);
    const raw = n.toString().padStart(digits + 1, "0");
    return (a[0] < 0n && n ? "−" : "") + (digits ? raw.slice(0, -digits) + "." + raw.slice(-digits) : raw);
  }
  const usd = (a, digits=2) => a[0] < 0n ? "−$" + fixed([-a[0], a[1]], digits) : "$" + fixed(a, digits);
  const pct = a => fixed(mul(a, hundred)) + "%";
  const units = (n, singular, plural = singular + "s") => n + " " + (n === 1n ? singular : plural);
  function bike(v) {
    const spokes = count(v.spokes, "spokes per box"), nipples = count(v.nipples, "nipples per box");
    const holes = count(v.holes, "holes in this wheel");
    const spokeBox = read(v.spokeCost, "spoke box cost"), nippleBox = read(v.nippleCost, "nipple box cost");
    const wheel = mul(rational(holes), add(div(spokeBox, rational(spokes)), div(nippleBox, rational(nipples))));
    const spokeBoxes = ceil(div(rational(holes), rational(spokes))), nippleBoxes = ceil(div(rational(holes), rational(nipples)));
    return [usd(wheel) + " in spokes and nipples per wheel", "Buying from zero stock requires " + units(spokeBoxes,"spoke box","spoke boxes") + " and " + units(nippleBoxes,"nipple box","nipple boxes") + ", costing " + usd(add(mul(spokeBox, rational(spokeBoxes)), mul(nippleBox, rational(nippleBoxes)))) + ".",
      "Remaining after this build: " + (spokeBoxes * spokes - holes) + " spokes and " + (nippleBoxes * nipples - holes) + " nipples."];
  }
  function drop(v) {
    const part=read(v.part,"part cost"), fee=read(v.fee,"drop fee",true), freight=read(v.freight,"freight paid",true);
    const retail=read(v.retail,"item selling price"), recovered=read(v.recovered,"shipping collected",true);
    const receipts=add(retail,recovered), cost=add(part,add(fee,freight)), profit=sub(receipts,cost);
    return [usd(profit) + " contribution per order", usd(receipts) + " in pre-tax receipts less " + usd(cost) + " in part, drop and freight charges.",
      pct(div(profit,receipts)) + " of order revenue remains before processing fees, returns and overhead. Shipping collected less shipping paid: " + usd(sub(recovered,freight)) + "."];
  }
  function pallet(v) {
    const qty=rational(count(v.qty,"identical kits on the pallet"));
    const a=add(read(v.partA,"Meyer unit quote"),div(read(v.freightA,"Meyer shipment charges",true),qty));
    const b=add(read(v.partB,"Keystone unit quote"),div(read(v.freightB,"Keystone shipment charges",true),qty));
    const gap=sub(a,b);
    return [gap[0] === 0n ? "Equal delivered cost per kit" : (gap[0] < 0n ? "Meyer" : "Keystone") + " has the lower delivered cost",
      "Meyer " + usd(a,4) + " per kit · Keystone " + usd(b,4) + " per kit.",
      "Whole-order totals: Meyer " + usd(mul(a,qty)) + " and Keystone " + usd(mul(b,qty)) + " for " + qty[0] + " identical kits."];
  }
  function coil(v) {
    const length=read(v.length,"coil length"), rem=read(v.reserve,"unusable length",true), cut=read(v.cut,"length of each cut");
    const usable=sub(length,rem);
    if(usable[0]<=0n) throw Error("Unusable length must leave some cable on the coil.");
    const pieces=floor(div(usable,cut));
    if(pieces===0n) throw Error("Usable length is too short for one unbroken cut.");
    const cost=read(v.cost,"coil cost"), each=div(cost,rational(pieces)), retail=read(v.retail,"selling price per cut");
    return [pieces + " complete cable cuts per coil", "Remaining usable cable: " + fixed(sub(usable,mul(cut,rational(pieces))),2) + " ft. Cost allocated per complete cut: " + usd(each,4) + ".",
      "At " + usd(retail) + " per cut, gross margin is " + pct(div(sub(retail,each),retail)) + " when the remainder earns no revenue."];
  }
  function portions(v) {
    const packs=rational(count(v.packs,"inner packs per case")), oz=read(v.oz,"net ounces per inner pack");
    const yieldPct=read(v.yield,"usable yield percent"), serving=read(v.serving,"ounces per serving");
    if(sub(yieldPct,hundred)[0]>0n) throw Error("Usable yield cannot exceed 100%.");
    const weight=mul(mul(packs,oz),div(yieldPct,hundred)), servings=floor(div(weight,serving));
    if(!servings) throw Error("The usable case weight does not fill one serving.");
    const cost=read(v.cost,"delivered case cost");
    return [servings + " complete servings per case", fixed(weight,2) + " usable oz across all inner packs. " + fixed(sub(weight,mul(serving,rational(servings))),2) + " oz remain after portioning.",
      "Ingredient cost: " + usd(div(cost,rational(servings)),4) + " per finished serving. Inner-pack purchase cost: " + usd(div(cost,packs),4) + "."];
  }
  function bins(v) {
    const boxes=count(v.boxes,"boxes per master carton"), pieces=count(v.pieces,"fasteners per box");
    const bag=count(v.bag,"fasteners per retail bag"), target=count(v.target,"retail bags needed");
    const cartonCost=read(v.cost,"master carton cost"), bagCost=read(v.bagCost,"bag and label cost",true);
    const per=boxes*pieces, required=target*bag, cartons=ceil(div(rational(required),rational(per)));
    const material=mul(div(cartonCost,rational(per)),rational(bag));
    return [units(cartons,"master carton") + " to fill " + units(target,"bag"),
      "Each carton contains " + per + " fasteners. Packing " + required + " leaves " + (cartons*per-required) + " loose fasteners from this purchase.",
      "Material and packaging cost: " + usd(add(material,bagCost),4) + " per bag. Carton purchase outlay: " + usd(mul(cartonCost,rational(cartons))) + "."];
  }
  function pipe(v) {
    const feet=read(v.feet,"required feet"), stick=read(v.stick,"stock length in feet"), rate=read(v.rate,"cost per 100 feet"), quote=read(v.quote,"cost per stick");
    const sticks=ceil(div(feet,stick)), bought=mul(rational(sticks),stick);
    const a=mul(div(rate,hundred),bought), b=mul(quote,rational(sticks)), gap=sub(a,b);
    return [units(sticks,"full stock length") + " required", "Buy " + fixed(bought,2) + " ft and carry " + fixed(sub(bought,feet),2) + " ft of excess if cuts can be pooled.",
      "At the hundred-foot rate: " + usd(a) + ". At the stick quote: " + usd(b) + ". " + (gap[0]===0n ? "Quotes tie." : (gap[0]<0n ? "The hundred-foot rate" : "The stick quote") + " costs less for this purchase.")];
  }
  function variety(v) {
    const a=count(v.aUnits,"cans in tray A"), b=count(v.bUnits,"cans in tray B");
    const aUse=count(v.aUse,"flavor A cans per bundle"), bUse=count(v.bUse,"flavor B cans per bundle");
    const setsA=a/aUse, setsB=b/bUse, sets=setsA<setsB ? setsA : setsB;
    if(!sets) throw Error("The two trays cannot fill one bundle in this flavor ratio.");
    const costA=read(v.aCost,"tray A cost"), costB=read(v.bCost,"tray B cost");
    const consumed=add(mul(div(costA,rational(a)),rational(aUse)),mul(div(costB,rational(b)),rational(bUse)));
    return [sets + " complete mixed-flavor bundles", "At " + aUse + " A and " + bUse + " B per bundle, " + (a-sets*aUse) + " A and " + (b-sets*bUse) + " B cans remain.",
      "Consumed stock costs " + usd(consumed,4) + " per bundle. Buying both trays costs " + usd(add(costA,costB)) + " before packaging."];
  }
  function bottle(v) {
    const size=count(v.size,"bottles per case"), need=count(v.need,"bottles to replenish");
    const cost=read(v.cost,"sealed case price"), each=read(v.each,"loose bottle price"), fee=read(v.fee,"split-line fee",true);
    const full=need/size, loose=need%size, round=full+(loose>0n?1n:0n);
    const mixed=add(mul(cost,rational(full)),loose?add(mul(each,rational(loose)),fee):rational(0n));
    const sealed=mul(cost,rational(round)), diff=sub(sealed,mixed);
    return [!loose ? "Exact full-case quantity" : diff[0]===0n ? "Both orders use the same cash" : diff[0]<0n ? "Rounding up costs less at checkout" : "The exact-quantity order uses less cash",
      units(full,"full case") + " plus " + units(loose,"loose bottle") + ": " + usd(mixed) + ". Sealed cases only: " + units(round,"case") + ", " + usd(sealed) + ".",
      "Sealed-case basis: " + usd(div(cost,rational(size)),4) + " per bottle. Rounding up adds " + (round*size-need) + " bottles to stock."];
  }
  const calculators = {"dist-wheel":bike, "dist-drop":drop, "dist-pallet":pallet, "dist-coil":coil, "dist-portion":portions,
    "dist-bin":bins, "dist-pipe":pipe, "dist-variety":variety, "dist-bottle":bottle};
  function evaluate(mode, values) {
    if(!Object.hasOwn(calculators,mode)) throw Error("Unknown distributor worksheet.");
    return calculators[mode](values);
  }
  if(typeof module !== "undefined" && module.exports) module.exports={evaluate};
  if(typeof window !== "undefined") window.DistributorChecks={evaluate};
})();
