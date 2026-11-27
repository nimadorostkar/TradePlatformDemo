package main

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestOpenAccountAndTransactionsInMemory(t *testing.T) {
	ctx := context.Background()
	s := newMemStore()
	u, err := s.Register(ctx, "wallet@example.com", "long-enough-password", Profile{Name: "W"})
	if err != nil {
		t.Fatal(err)
	}
	demo, err := s.OpenAccount(ctx, u.ID, 58, accountKindDemo, "USD", demoStartBalance)
	if err != nil {
		t.Fatal(err)
	}
	if demo.Kind != accountKindDemo || demo.Balance != demoStartBalance || demo.TypeID != 58 {
		t.Fatalf("demo account = %+v", demo)
	}
	if _, err := s.OpenAccount(ctx, u.ID, 57, "paper", "USD", 0); err == nil {
		t.Fatal("an unknown kind must be refused")
	}
	accounts, _ := s.Accounts(ctx, u.ID)
	if len(accounts) != 2 {
		t.Fatalf("expected the sign-up account plus the new one, got %d", len(accounts))
	}

	for i, kind := range []string{"deposit", "withdrawal", "transfer_out"} {
		if _, err := s.RecordTransaction(ctx, Transaction{UserID: u.ID, Login: demo.Login, Kind: kind, Amount: float64(i + 1), Currency: "USD"}); err != nil {
			t.Fatal(err)
		}
	}
	txs, _ := s.Transactions(ctx, u.ID, 10)
	if len(txs) != 3 || txs[0].Kind != "transfer_out" || txs[2].Kind != "deposit" || txs[0].Status != "completed" {
		t.Fatalf("transactions newest first = %+v", txs)
	}
	other, _ := s.Register(ctx, "other@example.com", "long-enough-password", Profile{})
	if txs, _ := s.Transactions(ctx, other.ID, 10); len(txs) != 0 {
		t.Fatal("transactions leaked across users")
	}
}

func TestVerificationLevelsAndLimits(t *testing.T) {
	u := &User{KYCStatus: kycUnverified, AddressStatus: kycUnverified, SuitabilityStatus: kycUnverified}
	if verificationLevel(u) != kycLevelNone {
		t.Fatal("a fresh user has no level")
	}
	if l, limited := depositLimit(u); !limited || l != 0 {
		t.Fatal("no deposits before the profile is complete")
	}
	u.Name, u.Profile = "A", Profile{Name: "A", Phone: "+1 555 0100", Country: "US", City: "NYC"}
	if l, _ := depositLimit(u); l != 2000 || verificationLevel(u) != kycLevelNone {
		t.Fatal("a complete profile allows 2,000")
	}
	u.KYCStatus = kycVerified
	if verificationLevel(u) != kycLevelIdentity {
		t.Fatal("verified identity is level 1")
	}
	u.AddressStatus = kycVerified
	if verificationLevel(u) != kycLevelAddress {
		t.Fatal("verified address is level 2")
	}
	u.SuitabilityStatus = kycVerified
	if verificationLevel(u) != kycLevelFull {
		t.Fatal("the questionnaire and tax details make level 3")
	}

	dto := verificationDTO(u, 150, nil, nil, 0)
	if dto["depositLimit"] != nil || dto["verified"] != true || dto["fullyVerified"] != true || dto["stepsComplete"] != 4 {
		t.Fatalf("fully verified dto = %v", dto)
	}
	u.AddressStatus, u.SuitabilityStatus = kycUnverified, kycUnverified
	dto = verificationDTO(u, 150, nil, nil, 20*time.Second)
	if dto["depositLimit"] != 20000.0 || dto["depositRemaining"] != 19850.0 || dto["verified"] != false || dto["autoReviewSeconds"] != 20 {
		t.Fatalf("level-1 dto = %v", dto)
	}
}

func TestIdentityAndAddressRules(t *testing.T) {
	if _, _, _, err := normalizeIdentity("passport", "X1", "1990-01-01"); err == nil {
		t.Fatal("a two-character document number must be refused")
	}
	tooYoung := time.Now().AddDate(-17, 0, 0).Format("2006-01-02")
	if _, _, _, err := normalizeIdentity("passport", "AB123456", tooYoung); err == nil || !strings.Contains(err.Error(), "18") {
		t.Fatalf("minors must be refused, got %v", err)
	}
	docType, number, _, err := normalizeIdentity("Passport", "AB123456", "1990-01-01")
	if err != nil || docType != "passport" {
		t.Fatalf("normalized = %q %v", docType, err)
	}
	if got := maskDocument(number); got != "****3456" {
		t.Fatalf("masked document = %q", got)
	}
	if _, _, _, country, err := normalizeAddress("1 Main St", "London", "SW1A 1AA", "gb"); err != nil || country != "GB" {
		t.Fatalf("address = %q %v", country, err)
	}
	if _, _, _, _, err := normalizeAddress("x", "London", "SW1A 1AA", "GB"); err == nil {
		t.Fatal("a one-character address must be refused")
	}
}

func TestTradingPasswordRules(t *testing.T) {
	ctx := context.Background()
	s := newMemStore()
	u, _ := s.Register(ctx, "tp@example.com", "long-enough-password", Profile{})
	accounts, _ := s.Accounts(ctx, u.ID)
	login := accounts[0].Login
	for _, weak := range []string{"short1A", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHere"} {
		if err := s.SetTradingPassword(ctx, u.ID, login, weak); err == nil {
			t.Fatalf("%q must be refused", weak)
		}
	}
	if err := s.SetTradingPassword(ctx, u.ID, login, "Str0ngPassword"); err != nil {
		t.Fatal(err)
	}
	if err := s.SetTradingPassword(ctx, u.ID+1, login, "Str0ngPassword"); err == nil {
		t.Fatal("another user's account must not be writable")
	}
	accounts, _ = s.Accounts(ctx, u.ID)
	if !accounts[0].HasTradingPassword {
		t.Fatal("HasTradingPassword not reported")
	}
}
