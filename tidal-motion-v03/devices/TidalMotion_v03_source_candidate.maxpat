{
  "patcher": {
    "fileversion": 1,
    "appversion": {
      "major": 9,
      "minor": 1,
      "revision": 4,
      "architecture": "x64",
      "modernui": 1
    },
    "classnamespace": "box",
    "rect": [
      80,
      80,
      1420,
      980
    ],
    "bglocked": 0,
    "openinpresentation": 1,
    "default_fontsize": 12.0,
    "default_fontface": 0,
    "default_fontname": "Arial",
    "gridonopen": 0,
    "gridsize": [
      8.0,
      8.0
    ],
    "gridsnaponopen": 0,
    "objectsnaponopen": 1,
    "devicewidth": 624.0,
    "description": "Tidal Motion offline Max source candidate; native validation NOT_RUN",
    "digest": "Uncalibrated, disconnected by default",
    "boxes": [
      {
        "box": {
          "id": "title",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            12,
            5,
            210,
            22
          ],
          "text": "Tidal Motion v0.3 candidate SOURCE",
          "fontname": "Arial",
          "fontsize": 11.0,
          "presentation": 1,
          "presentation_rect": [
            12,
            5,
            210,
            22
          ]
        }
      },
      {
        "box": {
          "id": "scope",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            230,
            5,
            382,
            22
          ],
          "text": "默认断开 · 尚未 Live 验收",
          "fontname": "Arial",
          "fontsize": 11.0,
          "presentation": 1,
          "presentation_rect": [
            230,
            5,
            382,
            22
          ]
        }
      },
      {
        "box": {
          "id": "ui_breathDepth",
          "maxclass": "live.dial",
          "numinlets": 1,
          "numoutlets": 2,
          "patching_rect": [
            12,
            35,
            86,
            54
          ],
          "parameter_enable": 1,
          "varname": "ui_breathDepth",
          "outlettype": [
            "",
            "float"
          ],
          "presentation": 1,
          "presentation_rect": [
            12,
            35,
            86,
            54
          ],
          "annotation_name": "Breath",
          "annotation": "Requested value; actual smoothed state is reported by the controller. No target is enabled automatically.",
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Breath",
              "parameter_shortname": "Breath",
              "parameter_type": 0,
              "parameter_mmin": 0,
              "parameter_mmax": 100,
              "parameter_initial": [
                0
              ],
              "parameter_initial_enable": 1,
              "parameter_modmode": 0,
              "parameter_order": 1,
              "parameter_unitstyle": 5
            }
          }
        }
      },
      {
        "box": {
          "id": "convert_breathDepth",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            12,
            195,
            90,
            22
          ],
          "text": "* 0.01",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "command_breathDepth",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            12,
            245,
            175.5,
            22
          ],
          "text": "prepend control breathDepth",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "ui_tideDepth",
          "maxclass": "live.dial",
          "numinlets": 1,
          "numoutlets": 2,
          "patching_rect": [
            132,
            35,
            86,
            54
          ],
          "parameter_enable": 1,
          "varname": "ui_tideDepth",
          "outlettype": [
            "",
            "float"
          ],
          "presentation": 1,
          "presentation_rect": [
            132,
            35,
            86,
            54
          ],
          "annotation_name": "Tide",
          "annotation": "Requested value; actual smoothed state is reported by the controller. No target is enabled automatically.",
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Tide",
              "parameter_shortname": "Tide",
              "parameter_type": 0,
              "parameter_mmin": 0,
              "parameter_mmax": 100,
              "parameter_initial": [
                0
              ],
              "parameter_initial_enable": 1,
              "parameter_modmode": 0,
              "parameter_order": 2,
              "parameter_unitstyle": 5
            }
          }
        }
      },
      {
        "box": {
          "id": "convert_tideDepth",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            132,
            195,
            90,
            22
          ],
          "text": "* 0.01",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "command_tideDepth",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            132,
            245,
            162.5,
            22
          ],
          "text": "prepend control tideDepth",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "ui_center",
          "maxclass": "live.dial",
          "numinlets": 1,
          "numoutlets": 2,
          "patching_rect": [
            252,
            35,
            86,
            54
          ],
          "parameter_enable": 1,
          "varname": "ui_center",
          "outlettype": [
            "",
            "float"
          ],
          "presentation": 1,
          "presentation_rect": [
            252,
            35,
            86,
            54
          ],
          "annotation_name": "Center",
          "annotation": "Requested value; actual smoothed state is reported by the controller. No target is enabled automatically.",
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Center",
              "parameter_shortname": "Center",
              "parameter_type": 0,
              "parameter_mmin": 0,
              "parameter_mmax": 100,
              "parameter_initial": [
                15
              ],
              "parameter_initial_enable": 1,
              "parameter_modmode": 0,
              "parameter_order": 3,
              "parameter_unitstyle": 5
            }
          }
        }
      },
      {
        "box": {
          "id": "convert_center",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            252,
            195,
            90,
            22
          ],
          "text": "* 0.01",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "command_center",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            252,
            245,
            143.0,
            22
          ],
          "text": "prepend control center",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "ui_shortBars",
          "maxclass": "live.dial",
          "numinlets": 1,
          "numoutlets": 2,
          "patching_rect": [
            372,
            35,
            86,
            54
          ],
          "parameter_enable": 1,
          "varname": "ui_shortBars",
          "outlettype": [
            "",
            "float"
          ],
          "presentation": 1,
          "presentation_rect": [
            372,
            35,
            86,
            54
          ],
          "annotation_name": "Short",
          "annotation": "Requested value; actual smoothed state is reported by the controller. No target is enabled automatically.",
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Short",
              "parameter_shortname": "Short",
              "parameter_type": 2,
              "parameter_mmin": 0,
              "parameter_mmax": 1,
              "parameter_initial": [
                1
              ],
              "parameter_initial_enable": 1,
              "parameter_modmode": 0,
              "parameter_order": 4,
              "parameter_unitstyle": 9,
              "parameter_enum": [
                "2",
                "4"
              ]
            }
          }
        }
      },
      {
        "box": {
          "id": "convert_shortBars",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            372,
            195,
            136.5,
            22
          ],
          "text": "expr pow(2., $i1 + 1)",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "command_shortBars",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            372,
            245,
            162.5,
            22
          ],
          "text": "prepend control shortBars",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "ui_longBars",
          "maxclass": "live.dial",
          "numinlets": 1,
          "numoutlets": 2,
          "patching_rect": [
            492,
            35,
            86,
            54
          ],
          "parameter_enable": 1,
          "varname": "ui_longBars",
          "outlettype": [
            "",
            "float"
          ],
          "presentation": 1,
          "presentation_rect": [
            492,
            35,
            86,
            54
          ],
          "annotation_name": "Long",
          "annotation": "Requested value; actual smoothed state is reported by the controller. No target is enabled automatically.",
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Long",
              "parameter_shortname": "Long",
              "parameter_type": 2,
              "parameter_mmin": 0,
              "parameter_mmax": 1,
              "parameter_initial": [
                1
              ],
              "parameter_initial_enable": 1,
              "parameter_modmode": 0,
              "parameter_order": 5,
              "parameter_unitstyle": 9,
              "parameter_enum": [
                "8",
                "16"
              ]
            }
          }
        }
      },
      {
        "box": {
          "id": "convert_longBars",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            492,
            195,
            136.5,
            22
          ],
          "text": "expr pow(2., $i1 + 3)",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "command_longBars",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            492,
            245,
            156.0,
            22
          ],
          "text": "prepend control longBars",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "enable",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            12,
            96,
            92,
            22
          ],
          "text": "Enable OWN",
          "texton": "Enable OWN",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            12,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "enable_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            12,
            536,
            122,
            22
          ],
          "text": "enable",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "freeze",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            112,
            96,
            92,
            22
          ],
          "text": "Freeze",
          "texton": "Freeze",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            112,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "freeze_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            112,
            536,
            122,
            22
          ],
          "text": "freeze 1",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "resume",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            212,
            96,
            92,
            22
          ],
          "text": "Resume",
          "texton": "Resume",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            212,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "resume_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            212,
            536,
            122,
            22
          ],
          "text": "freeze 0",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "home",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            312,
            96,
            92,
            22
          ],
          "text": "Home",
          "texton": "Home",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            312,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "home_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            312,
            536,
            122,
            22
          ],
          "text": "home",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "release",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            412,
            96,
            92,
            22
          ],
          "text": "Safe Release",
          "texton": "Safe Release",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            412,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "release_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            412,
            536,
            122,
            22
          ],
          "text": "release",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "panic",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            512,
            96,
            92,
            22
          ],
          "text": "Panic",
          "texton": "Panic",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            512,
            96,
            92,
            20
          ]
        }
      },
      {
        "box": {
          "id": "panic_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            512,
            536,
            122,
            22
          ],
          "text": "panic",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "dump_state",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            12,
            121,
            150,
            22
          ],
          "text": "State / 映射详情",
          "texton": "State / 映射详情",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            12,
            121,
            150,
            20
          ]
        }
      },
      {
        "box": {
          "id": "dump_state_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            12,
            561,
            180,
            22
          ],
          "text": "dump_state",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "store_state",
          "maxclass": "textbutton",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            174,
            121,
            110,
            22
          ],
          "text": "Store State",
          "texton": "Store State",
          "mode": 0,
          "outputmode": 1,
          "parameter_enable": 0,
          "outlettype": [
            "",
            "",
            "int"
          ],
          "presentation": 1,
          "presentation_rect": [
            174,
            121,
            110,
            20
          ]
        }
      },
      {
        "box": {
          "id": "store_state_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            174,
            561,
            140,
            22
          ],
          "text": "store_state",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "tidal_note",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            296,
            122,
            312,
            20
          ],
          "text": "Depth 0 为固定基值；保存Set前点Store State。",
          "fontname": "Arial",
          "fontsize": 11.0,
          "presentation": 1,
          "presentation_rect": [
            296,
            122,
            312,
            20
          ]
        }
      },
      {
        "box": {
          "id": "status",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            12,
            149,
            600,
            20
          ],
          "text": "DISARMED — no calibrated target; source candidate only",
          "outlettype": [
            ""
          ],
          "presentation": 1,
          "presentation_rect": [
            12,
            149,
            600,
            20
          ]
        }
      },
      {
        "box": {
          "id": "motion_host",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 18,
          "patching_rect": [
            40,
            320,
            640,
            22
          ],
          "text": "js max_motion_host.js tidal",
          "varname": "motion_host",
          "outlettype": [
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            ""
          ],
          "saved_object_attributes": {
            "filename": "max_motion_host.js",
            "autowatch": 0,
            "parameter_enable": 0
          }
        }
      },
      {
        "box": {
          "id": "state_set",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            40,
            370,
            90,
            22
          ],
          "text": "prepend set",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "state_json",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            40,
            405,
            720,
            22
          ],
          "text": "Use State / 映射详情 to inspect current JSON",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "device_loaded",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            40,
            685,
            97.5,
            22
          ],
          "text": "live.thisdevice",
          "outlettype": [
            "",
            "",
            ""
          ]
        }
      },
      {
        "box": {
          "id": "defer_init",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            40,
            720,
            90,
            22
          ],
          "text": "deferlow",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "init_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            40,
            755,
            80,
            22
          ],
          "text": "init",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "initial_disconnect",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 1,
          "patching_rect": [
            220,
            685,
            90,
            22
          ],
          "text": "loadmess id 0",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "remote_0",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            40,
            840,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_1",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            370,
            840,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_2",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            700,
            840,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_3",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            1030,
            840,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_4",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            40,
            895,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_5",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            370,
            895,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_6",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            700,
            895,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "remote_7",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            1030,
            895,
            260.0,
            22
          ],
          "text": "live.remote~ @normalized 0 @smoothing 10",
          "outlettype": [
            ""
          ],
          "saved_object_attributes": {
            "_persistence": 0,
            "normalized": 0,
            "smoothing": 10.0
          }
        }
      },
      {
        "box": {
          "id": "audio_in",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 2,
          "patching_rect": [
            1050,
            320,
            100,
            22
          ],
          "text": "plugin~",
          "outlettype": [
            "signal",
            "signal"
          ]
        }
      },
      {
        "box": {
          "id": "audio_out",
          "maxclass": "newobj",
          "numinlets": 2,
          "numoutlets": 2,
          "patching_rect": [
            1050,
            370,
            100,
            22
          ],
          "text": "plugout~",
          "outlettype": [
            "signal",
            "signal"
          ]
        }
      },
      {
        "box": {
          "id": "state_pattr",
          "maxclass": "newobj",
          "numinlets": 1,
          "numoutlets": 3,
          "patching_rect": [
            700,
            685,
            273.0,
            22
          ],
          "text": "pattr controller_state @bindto motion_host",
          "outlettype": [
            "",
            "",
            ""
          ],
          "varname": "controller_state",
          "saved_object_attributes": {
            "parameter_enable": 1,
            "parameter_mappable": 0
          },
          "saved_attribute_attributes": {
            "valueof": {
              "parameter_longname": "Tidal State",
              "parameter_shortname": "State",
              "parameter_type": 3,
              "parameter_invisible": 1,
              "parameter_modmode": 0,
              "parameter_order": 100
            }
          }
        }
      },
      {
        "box": {
          "id": "persistence_note",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            700,
            725,
            570,
            40
          ],
          "text": "Blob / Stored Only; binds JS getvalueof/setvalueof. Native save/reopen is NOT_RUN.",
          "fontname": "Arial",
          "fontsize": 11.0
        }
      },
      {
        "box": {
          "id": "bind_note",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            700,
            420,
            570,
            55
          ],
          "text": "高级：先在独立测试Set选择目标并准备真实校准JSON，再手动编辑下方bind消息。示例NOT_CALIBRATED不会启用。",
          "fontname": "Arial",
          "fontsize": 11.0
        }
      },
      {
        "box": {
          "id": "bind_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            700,
            485,
            570,
            22
          ],
          "text": "bind 0 \"REPLACE_WITH_REAL_CALIBRATION_JSON\"",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "source_note",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            700,
            540,
            570,
            45
          ],
          "text": "Source candidate: open inside a real Max Audio Effect and Save As AMXD in Max; do not rename JSON.",
          "fontname": "Arial",
          "fontsize": 11.0
        }
      },
      {
        "box": {
          "id": "inspect_target_command",
          "maxclass": "message",
          "numinlets": 2,
          "numoutlets": 1,
          "patching_rect": [
            700,
            600,
            160,
            22
          ],
          "text": "inspect_target",
          "outlettype": [
            ""
          ]
        }
      },
      {
        "box": {
          "id": "inspect_note",
          "maxclass": "comment",
          "numinlets": 1,
          "numoutlets": 0,
          "patching_rect": [
            880,
            600,
            390,
            38
          ],
          "text": "高级只读：返回当前身份，不接受范围、不接管参数。结果在state_json。",
          "fontname": "Arial",
          "fontsize": 11.0
        }
      }
    ],
    "lines": [
      {
        "patchline": {
          "source": [
            "ui_breathDepth",
            0
          ],
          "destination": [
            "convert_breathDepth",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "convert_breathDepth",
            0
          ],
          "destination": [
            "command_breathDepth",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "command_breathDepth",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "ui_tideDepth",
            0
          ],
          "destination": [
            "convert_tideDepth",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "convert_tideDepth",
            0
          ],
          "destination": [
            "command_tideDepth",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "command_tideDepth",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "ui_center",
            0
          ],
          "destination": [
            "convert_center",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "convert_center",
            0
          ],
          "destination": [
            "command_center",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "command_center",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "ui_shortBars",
            0
          ],
          "destination": [
            "convert_shortBars",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "convert_shortBars",
            0
          ],
          "destination": [
            "command_shortBars",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "command_shortBars",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "ui_longBars",
            0
          ],
          "destination": [
            "convert_longBars",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "convert_longBars",
            0
          ],
          "destination": [
            "command_longBars",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "command_longBars",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "enable",
            0
          ],
          "destination": [
            "enable_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "enable_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "freeze",
            0
          ],
          "destination": [
            "freeze_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "freeze_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "resume",
            0
          ],
          "destination": [
            "resume_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "resume_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "home",
            0
          ],
          "destination": [
            "home_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "home_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "release",
            0
          ],
          "destination": [
            "release_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "release_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "panic",
            0
          ],
          "destination": [
            "panic_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "panic_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "dump_state",
            0
          ],
          "destination": [
            "dump_state_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "dump_state_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "store_state",
            0
          ],
          "destination": [
            "store_state_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "store_state_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            16
          ],
          "destination": [
            "status",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            17
          ],
          "destination": [
            "state_set",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "state_set",
            0
          ],
          "destination": [
            "state_json",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "device_loaded",
            0
          ],
          "destination": [
            "defer_init",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "defer_init",
            0
          ],
          "destination": [
            "init_command",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "init_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            0
          ],
          "destination": [
            "remote_0",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            1
          ],
          "destination": [
            "remote_0",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_0",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            2
          ],
          "destination": [
            "remote_1",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            3
          ],
          "destination": [
            "remote_1",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_1",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            4
          ],
          "destination": [
            "remote_2",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            5
          ],
          "destination": [
            "remote_2",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_2",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            6
          ],
          "destination": [
            "remote_3",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            7
          ],
          "destination": [
            "remote_3",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_3",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            8
          ],
          "destination": [
            "remote_4",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            9
          ],
          "destination": [
            "remote_4",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_4",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            10
          ],
          "destination": [
            "remote_5",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            11
          ],
          "destination": [
            "remote_5",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_5",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            12
          ],
          "destination": [
            "remote_6",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            13
          ],
          "destination": [
            "remote_6",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_6",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            14
          ],
          "destination": [
            "remote_7",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "motion_host",
            15
          ],
          "destination": [
            "remote_7",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "initial_disconnect",
            0
          ],
          "destination": [
            "remote_7",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "audio_in",
            0
          ],
          "destination": [
            "audio_out",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "audio_in",
            1
          ],
          "destination": [
            "audio_out",
            1
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "bind_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      },
      {
        "patchline": {
          "source": [
            "inspect_target_command",
            0
          ],
          "destination": [
            "motion_host",
            0
          ]
        }
      }
    ],
    "parameters": {
      "ui_breathDepth": [
        "Breath",
        "Breath",
        0
      ],
      "ui_tideDepth": [
        "Tide",
        "Tide",
        0
      ],
      "ui_center": [
        "Center",
        "Center",
        0
      ],
      "ui_shortBars": [
        "Short",
        "Short",
        0
      ],
      "ui_longBars": [
        "Long",
        "Long",
        0
      ],
      "state_pattr": [
        "Tidal State",
        "State",
        0
      ]
    },
    "dependency_cache": [
      {
        "name": "family_motion_core.js",
        "bootpath": ".",
        "patcherrelativepath": ".",
        "type": "TEXT",
        "implicit": 1
      },
      {
        "name": "tidal_motion_core.js",
        "bootpath": ".",
        "patcherrelativepath": ".",
        "type": "TEXT",
        "implicit": 1
      },
      {
        "name": "binding_guard.js",
        "bootpath": ".",
        "patcherrelativepath": ".",
        "type": "TEXT",
        "implicit": 1
      },
      {
        "name": "max_motion_host.js",
        "bootpath": ".",
        "patcherrelativepath": ".",
        "type": "TEXT",
        "implicit": 1
      }
    ],
    "autosave": 0
  }
}
