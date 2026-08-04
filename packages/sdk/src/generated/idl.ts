// Generated from programs/vault/src/lib.rs by Anchor. Do not edit.
export const VAULT_IDL = {
  "address": "FZZw4RRPKjLyizaPsC3drWqEwuhqacktgGRofnqru495",
  "metadata": {
    "name": "vault",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Transparent V0 dead-man-switch custody vault"
  },
  "instructions": [
    {
      "name": "cancelActivation",
      "discriminator": [
        32,
        73,
        250,
        176,
        81,
        213,
        156,
        1
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "checkIn",
      "discriminator": [
        209,
        253,
        4,
        217,
        250,
        241,
        207,
        50
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "claim",
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "beneficiary",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "claimToken",
      "discriminator": [
        116,
        206,
        27,
        191,
        166,
        19,
        0,
        73
      ],
      "accounts": [
        {
          "name": "beneficiary",
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority"
        },
        {
          "name": "custody",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "closeClaimedTokenVault",
      "discriminator": [
        46,
        59,
        160,
        14,
        130,
        81,
        159,
        21
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority"
        },
        {
          "name": "beneficiary"
        },
        {
          "name": "custody",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "closeClaimedVault",
      "discriminator": [
        8,
        141,
        66,
        114,
        227,
        143,
        140,
        181
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "beneficiary",
          "writable": true
        },
        {
          "name": "custodyAuthority",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "closeTokenVault",
      "discriminator": [
        30,
        14,
        239,
        231,
        79,
        189,
        15,
        252
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority"
        },
        {
          "name": "custody",
          "writable": true
        },
        {
          "name": "refund",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "closeVault",
      "discriminator": [
        141,
        103,
        17,
        126,
        72,
        75,
        29,
        29
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "createTokenVault",
      "discriminator": [
        161,
        29,
        12,
        45,
        127,
        88,
        61,
        49
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "beneficiary"
        },
        {
          "name": "mint"
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority"
        },
        {
          "name": "custody",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram"
        }
      ],
      "args": [
        {
          "name": "vaultNonce",
          "type": "u64"
        },
        {
          "name": "inactivityPeriod",
          "type": "i64"
        },
        {
          "name": "gracePeriod",
          "type": "i64"
        }
      ]
    },
    {
      "name": "createVault",
      "discriminator": [
        29,
        237,
        247,
        208,
        193,
        82,
        54,
        135
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "beneficiary"
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "custodyAuthority",
          "writable": true
        },
        {
          "name": "systemProgram"
        }
      ],
      "args": [
        {
          "name": "vaultNonce",
          "type": "u64"
        },
        {
          "name": "inactivityPeriod",
          "type": "i64"
        },
        {
          "name": "gracePeriod",
          "type": "i64"
        }
      ]
    },
    {
      "name": "deposit",
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "custodyAuthority",
          "writable": true
        },
        {
          "name": "systemProgram"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "depositToken",
      "discriminator": [
        11,
        156,
        96,
        218,
        39,
        163,
        180,
        19
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "source",
          "writable": true
        },
        {
          "name": "custodyAuthority"
        },
        {
          "name": "custody",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "startActivation",
      "discriminator": [
        48,
        204,
        127,
        184,
        207,
        81,
        170,
        181
      ],
      "accounts": [
        {
          "name": "starter",
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "updateBeneficiary",
      "discriminator": [
        126,
        122,
        219,
        70,
        188,
        126,
        243,
        126
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "newBeneficiary"
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "updateSchedule",
      "discriminator": [
        121,
        160,
        17,
        111,
        16,
        230,
        228,
        70
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "inactivityPeriod",
          "type": "i64"
        },
        {
          "name": "gracePeriod",
          "type": "i64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "solCustody",
      "discriminator": [
        89,
        34,
        75,
        160,
        36,
        105,
        176,
        191
      ]
    },
    {
      "name": "vault",
      "discriminator": [
        211,
        8,
        232,
        43,
        2,
        152,
        117,
        119
      ]
    }
  ],
  "types": [
    {
      "name": "activationCancelled",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "activationStarted",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "starter",
            "type": "pubkey"
          },
          {
            "name": "at",
            "type": "i64"
          },
          {
            "name": "claimableAt",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "beneficiaryUpdated",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "oldBeneficiary",
            "type": "pubkey"
          },
          {
            "name": "newBeneficiary",
            "type": "pubkey"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "checkedIn",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "claimed",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "beneficiary",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "claimedVaultClosed",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "assetMint",
            "type": "pubkey"
          },
          {
            "name": "rentRefunded",
            "type": "u64"
          },
          {
            "name": "lateAssetsToBeneficiary",
            "type": "u64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "deposited",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "scheduleUpdated",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "inactivityPeriod",
            "type": "i64"
          },
          {
            "name": "gracePeriod",
            "type": "i64"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "solCustody",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "vault",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "vaultStatus"
              }
            }
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "beneficiary",
            "type": "pubkey"
          },
          {
            "name": "assetMint",
            "type": "pubkey"
          },
          {
            "name": "custodyAccount",
            "type": "pubkey"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "lastCheckIn",
            "type": "i64"
          },
          {
            "name": "inactivityPeriod",
            "type": "i64"
          },
          {
            "name": "gracePeriod",
            "type": "i64"
          },
          {
            "name": "activationStartedAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "claimedAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "vaultNonce",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "vaultCancelled",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "vaultClosed",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "assetMint",
            "type": "pubkey"
          },
          {
            "name": "assetsRefunded",
            "type": "u64"
          },
          {
            "name": "rentRefunded",
            "type": "u64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "vaultCreated",
      "type": {
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "beneficiary",
            "type": "pubkey"
          },
          {
            "name": "assetMint",
            "type": "pubkey"
          },
          {
            "name": "custodyAccount",
            "type": "pubkey"
          },
          {
            "name": "vaultNonce",
            "type": "u64"
          },
          {
            "name": "inactivityPeriod",
            "type": "i64"
          },
          {
            "name": "gracePeriod",
            "type": "i64"
          }
        ],
        "kind": "struct"
      }
    },
    {
      "name": "vaultStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "grace"
          },
          {
            "name": "claimed"
          }
        ]
      }
    }
  ],
  "constants": [],
  "events": [
    {
      "discriminator": [
        211,
        107,
        225,
        187,
        24,
        60,
        175,
        92
      ],
      "name": "activationCancelled"
    },
    {
      "discriminator": [
        110,
        133,
        82,
        180,
        177,
        165,
        208,
        215
      ],
      "name": "activationStarted"
    },
    {
      "discriminator": [
        154,
        201,
        61,
        115,
        198,
        239,
        210,
        212
      ],
      "name": "beneficiaryUpdated"
    },
    {
      "discriminator": [
        211,
        80,
        198,
        244,
        196,
        84,
        212,
        150
      ],
      "name": "checkedIn"
    },
    {
      "discriminator": [
        217,
        192,
        123,
        72,
        108,
        150,
        248,
        33
      ],
      "name": "claimed"
    },
    {
      "discriminator": [
        97,
        185,
        48,
        87,
        22,
        13,
        166,
        185
      ],
      "name": "claimedVaultClosed"
    },
    {
      "discriminator": [
        111,
        141,
        26,
        45,
        161,
        35,
        100,
        57
      ],
      "name": "deposited"
    },
    {
      "discriminator": [
        21,
        219,
        240,
        12,
        179,
        107,
        205,
        15
      ],
      "name": "scheduleUpdated"
    },
    {
      "discriminator": [
        137,
        72,
        110,
        157,
        80,
        107,
        59,
        181
      ],
      "name": "vaultCancelled"
    },
    {
      "discriminator": [
        238,
        129,
        38,
        228,
        227,
        118,
        249,
        215
      ],
      "name": "vaultClosed"
    },
    {
      "discriminator": [
        117,
        25,
        120,
        254,
        75,
        236,
        78,
        115
      ],
      "name": "vaultCreated"
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "zeroAmount",
      "msg": "amount must be positive"
    },
    {
      "code": 6001,
      "name": "invalidBeneficiary",
      "msg": "beneficiary must be a non-default address different from owner"
    },
    {
      "code": 6002,
      "name": "invalidInactivityPeriod",
      "msg": "inactivity period outside bounds"
    },
    {
      "code": 6003,
      "name": "invalidGracePeriod",
      "msg": "grace period outside bounds"
    },
    {
      "code": 6004,
      "name": "arithmeticOverflow",
      "msg": "checked arithmetic failed"
    },
    {
      "code": 6005,
      "name": "unsupportedVersion",
      "msg": "unsupported vault version"
    },
    {
      "code": 6006,
      "name": "invalidStatus",
      "msg": "invalid vault status"
    },
    {
      "code": 6007,
      "name": "inactivityPeriodNotElapsed",
      "msg": "inactivity period has not elapsed"
    },
    {
      "code": 6008,
      "name": "activationNotStarted",
      "msg": "activation has not started"
    },
    {
      "code": 6009,
      "name": "gracePeriodNotElapsed",
      "msg": "grace period has not elapsed"
    },
    {
      "code": 6010,
      "name": "emptyVault",
      "msg": "vault has no assets"
    },
    {
      "code": 6011,
      "name": "wrongAsset",
      "msg": "wrong asset type or mint"
    },
    {
      "code": 6012,
      "name": "alreadyClaimed",
      "msg": "vault was already claimed"
    },
    {
      "code": 6013,
      "name": "custodyNotEmpty",
      "msg": "token custody is not empty"
    },
    {
      "code": 6014,
      "name": "unsupportedTokenExtension",
      "msg": "Token-2022 mint extensions are not supported in V0"
    },
    {
      "code": 6015,
      "name": "invalidTokenMint",
      "msg": "token mint data is invalid"
    },
    {
      "code": 6016,
      "name": "invalidRentBalance",
      "msg": "custody balance is below its rent reserve"
    }
  ]
} as const;
