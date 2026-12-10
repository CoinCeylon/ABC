// PLACEHOLDER: Person A replaces this file with the real Mesh implementation
// (see the build guide, section 2.4 "Mint and list"). Keep the same signature.
//
// mintAndList(invoiceId, supplierAddr, price) -> Cardano tx hash
//   invoiceId: 64-hex Midnight invoice id, used as the token name
//   supplierAddr: supplier's Cardano address (addr_test1...)
//   price: what the investor pays, in tLKR

export async function mintAndList(invoiceId: string, supplierAddr: string, price: number): Promise<string> {
  if (process.env.FAKE_CARDANO === "1") {
    // Lets Person B test the whole backend before the Cardano side exists.
    console.log(`[FAKE_CARDANO] would mint ${invoiceId} for ${supplierAddr} at ${price} tLKR`);
    return "fake-" + invoiceId.slice(0, 16);
  }
  throw new Error("mintAndList is not implemented yet (Person A). Set FAKE_CARDANO=1 to test without Cardano.");
}
